#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p build
[ -d node_modules ] || npm ci

uvx --from ziglang==0.17.1 python-zig c++ -target wasm32-freestanding -Os -std=c++17 -nostdlib \
  -fno-exceptions -fno-rtti -w -Ifirmware firmware/main.cpp -o build/raw.wasm \
  -Wl,--no-entry -Wl,--export=__wasm_call_ctors -Wl,--export=run -Wl,--export=get_unlocked \
  -Wl,--export=get_nedry -Wl,--export=get_count -Wl,--export=get_wrong_count \
  -Wl,--export=get_hue -Wl,--export=get_buffer -Wl,--export=__heap_base
npx wasm-opt build/raw.wasm -O2 --asyncify \
  --pass-arg=asyncify-imports@env.wait_us,env.uart_write,env.leds_show -o build/firmware.wasm

node bundle.js
