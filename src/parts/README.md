# 游戏单文件分片

`src/index.html` 约 8MB，超过 GitHub 连接器单次推送上限，拆成 4 片存这里。
还原：`cat src/parts/index.part1.txt src/parts/index.part2.txt src/parts/index.part3.txt src/parts/index.part4.txt > src/index.html`
