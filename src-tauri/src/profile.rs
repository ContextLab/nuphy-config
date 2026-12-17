//! The settings a keyboard keeps in itself (keys, macros, advanced keys, sleep, typing), saved on the
//! Mac per keyboard model so every keyboard of that model can be brought in line when it connects.
//!
//! Keys are saved as remaps: only those that differ from the keyboard's own stock keymap, each with
//! the stock word it replaced. Another firmware or layout then keeps its own stock keys, and a remap
//! moves to another model only where that model has the same stock key in the same place.

use crate::engine::{check_key_word, Table, Wire, TABLES};
use crate::hid;
use serde_json::{json, Map, Value};

pub const LAYERS: usize = 8;
pub const WORDS: usize = hid::LAYER_BYTES / 2;

/// Everything read from one keyboard.
#[derive(Clone, Debug, PartialEq)]
pub struct Contents {
    /// All 8 layers, `WORDS` each, and the stock keymap alongside.
    pub keys: Vec<u16>,
    pub defaults: Vec<u16>,
    /// Mac, Windows.
    pub macros: [Vec<u8>; 2],
    /// In `TABLES` order.
    pub tables: [Vec<u8>; 3],
    pub sleep: Vec<u8>,
    /// Mac, Windows.
    pub func: [Vec<u8>; 2],
}

#[derive(Clone, Debug, PartialEq)]
pub struct Remap {
    pub layer: usize,
    pub index: usize,
    pub word: u16,
    /// The stock word at that place on the keyboard the remap was made on.
    pub was: u16,
}

/// What the Mac keeps for one model.
#[derive(Clone, Debug, PartialEq)]
pub struct Settings {
    pub remaps: Vec<Remap>,
    pub macros: [Vec<u8>; 2],
    pub tables: [Vec<u8>; 3],
    pub sleep: Vec<u8>,
    pub func: [Vec<u8>; 2],
}

/// One write: command, offset, data, bank.
pub type Write = (u8, usize, Vec<u8>, u8);

fn words(b: &[u8]) -> Vec<u16> {
    b.chunks(2).map(|w| (w[0] as u16) << 8 | w[1] as u16).collect()
}

/// Reads only.
pub fn read(kb: &impl Wire) -> Result<Contents, hid::Error> {
    let (mut keys, mut defaults) = (Vec::new(), Vec::new());
    for l in 0..LAYERS {
        keys.extend(words(&kb.get(hid::GET_KEYS, l * hid::LAYER_BYTES, hid::LAYER_BYTES, 0)?));
        defaults.extend(words(&kb.get(hid::GET_DEFAULT_KEYS, l * hid::LAYER_BYTES, hid::LAYER_BYTES, 0)?));
    }
    let block = |os: usize| kb.get(hid::GET_MACRO, os * hid::MACRO_BYTES, hid::MACRO_BYTES, 0);
    let table = |t: &Table| kb.get(t.get, 0, t.total, 0);
    Ok(Contents {
        keys,
        defaults,
        macros: [block(0)?, block(1)?],
        tables: [table(&TABLES[0])?, table(&TABLES[1])?, table(&TABLES[2])?],
        sleep: kb.get(hid::GET_SLEEP, 0, 4, 0)?,
        func: [kb.get(hid::GET_FUNC, 0, 4, 0)?, kb.get(hid::GET_FUNC, 0, 4, 1)?],
    })
}

/// The typing settings as the keyboard takes them: chatter 1-3 (0 reads as Low), then three switches.
fn func(b: &[u8]) -> Vec<u8> {
    b.iter().enumerate().map(|(i, v)| if i == 0 { (*v).clamp(1, 3) } else { (*v).min(1) }).collect()
}

impl Settings {
    /// A keyboard's own settings.
    pub fn of(c: &Contents) -> Settings {
        let remaps = c.keys.iter().zip(&c.defaults).enumerate().filter(|(_, (k, d))| k != d);
        Settings {
            remaps: remaps.map(|(i, (k, d))| Remap { layer: i / WORDS, index: i % WORDS, word: *k, was: *d }).collect(),
            macros: c.macros.clone(),
            tables: c.tables.clone(),
            sleep: c.sleep.clone(),
            func: c.func.clone().map(|f| func(&f)),
        }
    }

    /// What `c`'s keyboard should hold. `same_model` puts every remap where it was made; otherwise
    /// only on keys with the same stock function. Words the app may never write stay as they are.
    pub fn on(&self, c: &Contents, same_model: bool) -> Contents {
        let mut want = c.clone();
        want.keys = c.defaults.clone();
        for r in &self.remaps {
            let i = r.layer * WORDS + r.index;
            if same_model || c.defaults[i] == r.was {
                want.keys[i] = r.word;
            }
        }
        for (i, w) in want.keys.iter_mut().enumerate() {
            if check_key_word(i % WORDS, *w).is_err() {
                *w = c.keys[i];
            }
        }
        want.macros = self.macros.clone();
        for (n, t) in TABLES.iter().enumerate() {
            for at in (0..t.total).step_by(t.entry) {
                let entry = &self.tables[n][at..at + t.entry];
                if t.check(at, entry).is_ok() {
                    want.tables[n][at..at + t.entry].copy_from_slice(entry);
                }
            }
        }
        // Byte 3 of the sleep settings is unknown, so it stays the keyboard's own.
        want.sleep[0] = self.sleep[0].min(1);
        for i in [1, 2] {
            want.sleep[i] = self.sleep[i].clamp(5, 127);
        }
        want.func = self.func.clone().map(|f| func(&f));
        want
    }

    pub fn set_key(&mut self, layer: usize, index: usize, word: u16, was: u16) {
        self.remaps.retain(|r| (r.layer, r.index) != (layer, index));
        if word != was {
            self.remaps.push(Remap { layer, index, word, was });
        }
    }

    pub fn json(&self) -> Value {
        let hex = |b: &[u8]| b.iter().map(|x| format!("{x:02x}")).collect::<String>();
        json!({
            "remaps": self.remaps.iter().map(|r| json!({ "layer": r.layer, "index": r.index, "word": r.word, "was": r.was })).collect::<Vec<_>>(),
            "macros": self.macros.iter().map(|b| hex(b)).collect::<Vec<_>>(),
            "advanced": TABLES.iter().zip(&self.tables).map(|(t, b)| (t.name.to_string(), json!(hex(b)))).collect::<Map<_, _>>(),
            "sleep": self.sleep,
            "func": self.func,
        })
    }

    /// None if anything is missing or the wrong size, so a damaged file is never written to a keyboard.
    pub fn parse(v: &Value) -> Option<Settings> {
        let hex = |v: &Value, len: usize| -> Option<Vec<u8>> {
            let s = v.as_str().filter(|s| s.is_ascii() && s.len() == 2 * len)?;
            (0..len).map(|i| u8::from_str_radix(&s[2 * i..2 * i + 2], 16).ok()).collect()
        };
        let four = |v: &Value| -> Option<Vec<u8>> { v.as_array().filter(|a| a.len() == 4)?.iter().map(|b| u8::try_from(b.as_u64()?).ok()).collect() };
        let word = |v: &Value| u16::try_from(v.as_u64()?).ok();
        let remaps = v["remaps"].as_array()?.iter().map(|r| {
            let (layer, index) = (r["layer"].as_u64()? as usize, r["index"].as_u64()? as usize);
            (layer < LAYERS && index < WORDS).then_some(())?;
            Some(Remap { layer, index, word: word(&r["word"])?, was: word(&r["was"])? })
        });
        let table = |n: usize| hex(&v["advanced"][TABLES[n].name], TABLES[n].total);
        Some(Settings {
            remaps: remaps.collect::<Option<_>>()?,
            macros: [hex(&v["macros"][0], hid::MACRO_BYTES)?, hex(&v["macros"][1], hid::MACRO_BYTES)?],
            tables: [table(0)?, table(1)?, table(2)?],
            sleep: four(&v["sleep"])?,
            func: [four(&v["func"][0])?, four(&v["func"][1])?],
        })
    }
}

/// The writes that turn `have` into `want`: only what differs. Macros and advanced keys go first, so
/// no key points at one that isn't there yet.
pub fn writes(have: &Contents, want: &Contents) -> Vec<Write> {
    let mut out: Vec<Write> = Vec::new();
    for os in 0..2 {
        if have.macros[os] != want.macros[os] {
            out.push((hid::SET_MACRO, os * hid::MACRO_BYTES, want.macros[os].clone(), 0));
        }
    }
    for (n, t) in TABLES.iter().enumerate() {
        for at in (0..t.total).step_by(t.entry) {
            let entry = &want.tables[n][at..at + t.entry];
            if entry != &have.tables[n][at..at + t.entry] {
                out.push((t.set, at, entry.to_vec(), 0));
            }
        }
    }
    for (i, (h, w)) in have.keys.iter().zip(&want.keys).enumerate() {
        if h != w {
            out.push((hid::SET_KEYS, 2 * i, w.to_be_bytes().to_vec(), 0));
        }
    }
    if have.sleep != want.sleep {
        out.push((hid::SET_SLEEP, 0, want.sleep.clone(), 0));
    }
    for os in 0..2 {
        for (i, (h, w)) in func(&have.func[os]).iter().zip(&want.func[os]).enumerate() {
            if h != w {
                out.push((hid::SET_FUNC, i, vec![*w], os as u8));
            }
        }
    }
    out
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use std::cell::{Cell, RefCell};

    /// A keyboard's settings memory: what's written is what's read back.
    pub struct Memory {
        pub c: RefCell<Contents>,
        pub sets: Cell<usize>,
        /// Every command fails from this many writes on, as when the cable drops.
        pub fail_after: Cell<usize>,
    }

    impl Memory {
        pub fn stock() -> Memory {
            let mut defaults: Vec<u16> = (0..LAYERS * WORDS).map(|i| 4 + (i % 90) as u16).collect();
            defaults[WORDS + 5] = 0x7E13; // a stock Fn Reset key, which the app may never write
            let c = Contents {
                keys: defaults.clone(),
                defaults,
                macros: [vec![0; hid::MACRO_BYTES], vec![0; hid::MACRO_BYTES]],
                tables: [vec![0; TABLES[0].total], vec![0; TABLES[1].total], vec![0; TABLES[2].total]],
                sleep: vec![0, 120, 127, 4],
                func: [vec![1, 0, 0, 0], vec![1, 0, 0, 0]],
            };
            Memory { c: RefCell::new(c), sets: Cell::new(0), fail_after: Cell::new(usize::MAX) }
        }
    }

    impl Wire for Memory {
        fn set(&self, cmd: u8, offset: usize, data: &[u8], bank: u8) -> Result<(), hid::Error> {
            if self.sets.get() >= self.fail_after.get() {
                return Err(hid::Error::Other("gone".into()));
            }
            self.sets.set(self.sets.get() + 1);
            let mut c = self.c.borrow_mut();
            match cmd {
                hid::SET_KEYS => words(data).iter().enumerate().for_each(|(i, w)| c.keys[offset / 2 + i] = *w),
                hid::SET_MACRO => c.macros[offset / hid::MACRO_BYTES] = data.to_vec(),
                hid::SET_SLEEP => c.sleep = data.to_vec(),
                hid::SET_FUNC => c.func[bank as usize][offset] = data[0],
                _ => {
                    let n = TABLES.iter().position(|t| t.set == cmd).unwrap_or_else(|| panic!("unexpected write {cmd:#04x}"));
                    c.tables[n][offset..offset + data.len()].copy_from_slice(data);
                }
            }
            Ok(())
        }

        fn get(&self, cmd: u8, offset: usize, total: usize, bank: u8) -> Result<Vec<u8>, hid::Error> {
            let c = self.c.borrow();
            let bytes = |w: &[u16]| w.iter().flat_map(|w| w.to_be_bytes()).collect::<Vec<u8>>();
            let all = match cmd {
                hid::GET_KEYS => bytes(&c.keys),
                hid::GET_DEFAULT_KEYS => bytes(&c.defaults),
                hid::GET_MACRO => c.macros.concat(),
                hid::GET_SLEEP => c.sleep.clone(),
                hid::GET_FUNC => c.func[bank as usize].clone(),
                _ => c.tables[TABLES.iter().position(|t| t.get == cmd).unwrap_or_else(|| panic!("unexpected read {cmd:#04x}"))].clone(),
            };
            Ok(all[offset..offset + total].to_vec())
        }
    }

    fn customised() -> Memory {
        let kb = Memory::stock();
        {
            let mut c = kb.c.borrow_mut();
            c.keys[3] = 0x29;
            c.keys[4 * WORDS + 7] = 0x7F40;
            c.macros[0][0] = 64;
            c.tables[1][1] = 0x29;
            c.sleep = vec![1, 30, 60, 4];
            c.func[1] = vec![3, 1, 0, 0];
        }
        kb
    }

    fn sync(s: &Settings, kb: &Memory, same: bool) -> usize {
        let have = read(kb).unwrap();
        let w = writes(&have, &s.on(&have, same));
        w.iter().for_each(|(c, o, d, b)| kb.set(*c, *o, d, *b).unwrap());
        w.len()
    }

    #[test]
    fn a_second_keyboard_ends_up_the_same_and_is_then_left_alone() {
        let (first, second) = (customised(), Memory::stock());
        let s = Settings::of(&read(&first).unwrap());
        assert!(sync(&s, &second, true) > 0);
        assert_eq!(*second.c.borrow(), *first.c.borrow());
        assert_eq!(sync(&s, &second, true), 0, "nothing to write the next time");
    }

    #[test]
    fn a_key_put_back_to_stock_goes_back_on_the_other_keyboard_too() {
        let s = Settings::of(&read(&Memory::stock()).unwrap());
        let other = customised();
        sync(&s, &other, true);
        assert_eq!(*other.c.borrow().keys, *Memory::stock().c.borrow().keys);
    }

    #[test]
    fn newer_firmware_keeps_its_own_stock_keys() {
        let s = Settings::of(&read(&customised()).unwrap());
        let newer = Memory::stock();
        newer.c.borrow_mut().defaults[20] = 0x68;
        newer.c.borrow_mut().keys[20] = 0x68;
        sync(&s, &newer, true);
        assert_eq!(newer.c.borrow().keys[20], 0x68);
        assert_eq!(newer.c.borrow().keys[3], 0x29, "the remap still goes over");
    }

    #[test]
    fn another_model_takes_a_remap_only_on_the_same_stock_key() {
        let s = Settings::of(&read(&customised()).unwrap());
        let other = Memory::stock();
        other.c.borrow_mut().defaults[3] = 0x35;
        other.c.borrow_mut().keys[3] = 0x35;
        sync(&s, &other, false);
        assert_eq!(other.c.borrow().keys[3], 0x35, "a different key sits there");
        assert_eq!(other.c.borrow().keys[4 * WORDS + 7], 0x7F40);
    }

    #[test]
    fn words_that_can_reset_the_board_are_never_written() {
        let mut s = Settings::of(&read(&Memory::stock()).unwrap());
        s.set_key(0, 1, 0x7E00, 5);
        let kb = Memory::stock();
        kb.c.borrow_mut().keys[WORDS + 5] = 0x04; // the stock Reset key, remapped by hand
        let have = read(&kb).unwrap();
        assert!(writes(&have, &s.on(&have, true)).is_empty());
    }

    #[test]
    fn saved_settings_survive_the_file_and_damaged_ones_are_refused() {
        let s = Settings::of(&read(&customised()).unwrap());
        assert_eq!(Settings::parse(&s.json()).as_ref(), Some(&s));
        for (key, bad) in [("macros", json!(["00", "00"])), ("sleep", json!([1, 2])), ("remaps", json!([{ "layer": 8, "index": 0, "word": 4, "was": 5 }])), ("advanced", json!({})), ("func", json!(null))] {
            let mut v = s.json();
            v[key] = bad;
            assert_eq!(Settings::parse(&v), None, "{key}");
        }
    }
}
