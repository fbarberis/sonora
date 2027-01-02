cmake_minimum_required(VERSION 3.22.1)
project(sonora_usb_audio LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_library(sonora_usb_audio SHARED
    usb_uac_driver.cpp
)

find_library(log-lib log)

target_link_libraries(sonora_usb_audio
    ${log-lib}
)

# Android 15+ 16 KB ELF page-size alignment
target_link_options(sonora_usb_audio PRIVATE
    "-Wl,-z,max-page-size=16384"
)
