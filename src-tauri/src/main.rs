#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if std::env::args()
        .skip(1)
        .any(|arg| arg == "--version" || arg == "-V")
    {
        println!("NautilusDB {}", env!("CARGO_PKG_VERSION"));
        return;
    }
    nautilusdb_lib::run()
}
