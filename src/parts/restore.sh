#!/bin/sh
set -e
cd "$(dirname "$0")"
cat index.part1.txt index.part2.txt index.part3.txt index.part4.txt > ../index.html
echo "Restored: src/index.html"
echo "Open src/index.html in a browser to play. No server needed."
