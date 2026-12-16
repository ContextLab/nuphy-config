// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // The same binary is the `nuphy-config` command (Karabiner calls `nuphy-config hyper on`).
    let args: Vec<String> = std::env::args().skip(1).collect();
    if let Some(code) = nuphy_config_lib::cli(&args) {
        std::process::exit(code);
    }
    nuphy_config_lib::run();
}
