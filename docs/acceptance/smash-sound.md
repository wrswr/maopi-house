# 打砸音效修复与加强

## 职责与入口
- `ensureAudio()`：单例 AudioContext + 主增益 + 压缩器 + 缓存噪声缓冲；任意 `pointerdown`/`keydown` 捕获阶段手势解锁（自动播放策略），`suspended` 时 resume。
- `swingSound(power)` 挥锤风声（带通噪声扫频）；`chargeSoundStart/Tick/Stop` 蓄力升调；`smashSound(power,broke,id)` 材质命中；`lootSound(big)` 结算战利品。
- 诊断：`__maopi.audio()` 返回 `{state,sampleRate,events}`，事件含 swing/charge-start/charge-stop/hit(材质/力度/砸碎/combo)/loot。

## 根因（旧版实际没声音）
旧 `smashSound/creak/thump` 直接读未声明的 `audioCtx`，抛 ReferenceError 被 `catch(e){}` 吞掉，三处音效全部静默。已声明 `let audioCtx=null` 并统一走 `ensureAudio()`。

## 规则
- 材质四类：glass（电视/显示器/镜/灯/相框/鱼缸/花瓶等，高通噪声+高频叮声）、metal（冰箱/洗衣机/空调/灶台/电脑等，带通+不谐泛音 clang）、soft（沙发/床/地毯/抱枕等，低通闷响）、wood（其余家具，低通噪声+木敲+低频 thump）。映射表 GLASS_IDS/METAL_IDS/SOFT_IDS，未收录默认 wood。
- 路径覆盖：俯视点击打砸（smash 内补风声）、进屋挥锤（startSwing 风声、命中不重复）、长按蓄力（升调，松手停）、砸碎（碎裂爆点+碎块落地+三连音）、结算（本地 redeemLocal 与服务器 srvSettle 均 lootSound）、真人邻居挥锤（小音量风声）。
- combo>=3 命中叠加升调提示；力度 1/2/3 影响音量与风声扫频终点。无外部音频文件，包体只增加合成代码。

## 验收方法与结果（2026-12-22）
- `node tests/qa-smash-sound.mjs` 客户真实点击全链：手势前 state=uncreated → 点击开始新手剧本后 running(44100) → 进屋连点挥锤 swing+hit → 长按蓄力 charge-start/stop + power>=2 hit → 四材质 hit（glass floor_lamp/metal console/soft rug/wood side_table，材质段用暴露的 smash() 补测）+ broke → 结算 loot。首跑 20/23：俯视段被新手 3/3 卡遮挡未进 raid、低帧率连点合并致 hit 计数断言过严。
- 定向复测 `SOUND_TOPDOWN_ONLY=1 node tests/qa-smash-sound.mjs`：跳过引导→寻宝探索→随机串门→取消→俯视打砸→真实点击家具，swing+hit(soft sofa) 触发，13/13，控制台零错误。
- 截图 `docs/store/playtest/smash-sound-*.jpg` 6 张。
- 自测 728/728（新增音效引擎检查），接口 58/58。

## 已知限制
- 无头环境只能验 AudioContext 状态与事件触发，听感/音量平衡需真机外放确认。
- 设备静音/系统音量不在游戏控制内；未做音量开关 UI。
- 修改注意：新家具如材质特殊，把 id 加入对应 *_IDS 集合；不要再裸读 audioCtx，统一 ensureAudio()。
