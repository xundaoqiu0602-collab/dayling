# 每日课程生成器

`scripts/sync_daily.py` 可在本机和 GitHub Actions 上运行。它只处理静态课包，不读取手机中的笔记、作答或 FSRS 卡片。默认生成北京时间次日的课，已有同名文件时保留原课并重建索引。

## 常用命令

在项目根目录用 Python 3.12 运行。完全离线生成不需要安装第三方 Python 包。

```sh
python scripts/sync_daily.py --date 2027-01-03 --offline --data-dir .cache/trial
python -m pip install -r scripts/requirements.txt
python scripts/sync_daily.py --inspiration
npm run check
```

| 选项 | 用途 |
| --- | --- |
| `--date YYYY-MM-DD` | 指定日期。省略时生成北京时间的明天。 |
| `--offline` | 禁用外部请求和语音合成，允许读取本地缓存。 |
| `--no-sources` | 仅使用自带词库和场景，跳过远程语料及其缓存，仍可合成语音。 |
| `--no-tts` | 跳过在线语音合成，仍可拉取词库和例句。 |
| `--inspiration` | 使用 BBC、VOA、ScienceDaily 和 AWL 的关键词信号，默认关闭。 |
| `--cache-dir 路径` | 指定缓存目录，默认 `.cache/dayling`。请勿将其加入仓库。 |
| `--data-dir 路径` | 指定课包、历史与索引目录。试生成时可指定空目录。 |
| `--enrich-existing` | 原地补充已有课包可匹配的词族、用法、听辨提示和缺失的备用池，重建历史。只需本地词库，不重录主课音频。建议先备份自己的课包。 |

每日工作流的手动触发器可填写日期、跳过语音合成、启用参考词频。若希望定时任务也参考词频，可以在仓库 Settings → Secrets and variables → Actions → Variables 中加一个值为 `true` 的 `DAYLING_INSPIRATION`。这些选项均无需设置密钥。

## 选课与去重

- [场景库](../scripts/scenes) 有 10 类，每类 7 个独立情境。每个场景包含具体任务、情境限制、目标词块及其易错用法。前十个场景逐篇编写听说写材料，其余场景组合独立的情境、论点和可复用句式。L1 至 L5 逐步增加语境、句长与从句复杂度，难词标注是练习提示。
- [选课程序](../scripts/daily_catalog.py) 按日期扫描 `data/days/*.json`，计算与目标日期的间隔，补课时也会考虑之后已有的教材。每次重建 `manifest.json` 及 `used_history.json`，后者含主题、类别、场景 ID、核心词、主课与备用短语、规范化句子 ID 及已用 Tatoeba ID。历史可从静态教材恢复，不需要数据库。
- 优先选未出现或间隔最久的主题，兼顾类别轮换和可选的词频。连续生成 70 课后主题会再次出现。核心词优先排除 75 天内的旧词，并考虑语境、考试方向和同日词族冲突。选词时优先匹配[首批情境的精选词](../scripts/vocabulary_hints.txt)。场景目标词块彼此不同，额外搭配与备用句来自有限词库，耗尽后按使用间隔择优复用。
- 一份新课默认 12 个核心词、8 组主课短语、5 条 L1 至 L5 主句、1 道口语题、1 道写作题。3 个目标词块在本课听力、口语参考和写作参考中直接出现。浏览器按实际文本展示复现位置。
- `extraPool` 含 5 个补充短语与其配套的 3 句双语练习，有合适的 Tatoeba 例句时再加至多 2 句。浏览器中的「从 Tatoeba 补充一组」单独按需查询，优先返回有录音的许可例句。无网络或可用句子不足时使用本课材料。旧课未定义该字段时可直接用主课复练。

## 语料与授权

- [离线词库说明](../scripts/lexicon/NOTICE.md) 列出来源与改编方式。保留 Word Atlas contributors 的署名及 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 许可。少数词没有常见派生词，展示相关复合词或表达。CET-6 和 IELTS 标记是备考分类。
- [KyleBing 六级词库](https://github.com/KyleBing/english-vocabulary) 与 [Word Atlas](https://github.com/designfuchen/word-atlas) 用于比对词形和选编例句、搭配。采用 KyleBing 数据时一同保存 `data/licenses/KyleBing.txt`。来自 [verbs.json](https://github.com/little-brother/english-phrasal-verbs/blob/master/verbs.json) 的词形只用于比对。中文提示和配套例句来自本地课程。
- 可选的[词频程序](../scripts/inspiration.py) 只统计 [BBC Learning English](https://podcasts.files.bbci.co.uk/p02pc9tn.rss)、[VOA Learning English](https://learningenglish.voanews.com/api/zbmroml-vomx-tpeqboo_) 和 [ScienceDaily](https://www.sciencedaily.com/rss/top/science.xml) 每个源前 40 项的标题及短摘要中的已知词块，结合 [AWL](https://www.eapfoundation.com/vocab/academic/awllists/) 词形调整选材排序。缓存中只保留这些来源的匹配频次，不抓取文章页、新闻音频或全文。题目由本地场景生成。
- [Tatoeba](https://api.tatoeba.org/) 使用英文原句、中文直接译文及 `include=audios`。原文、译文均须有作者、通过审核且许可为 CC BY 2.0 FR 或 CC0 1.0。录音只接受唯一版本，须有明确作者、归属链接及允许的许可。授权不明或歧义录音会跳过。HTML 音频播放器直接播放许可链接，不跨域预缓存。无录音的合格句子使用系统朗读。课包或在线加练记录随附署名及许可。
- [edge-tts](https://github.com/rany2/edge-tts) 只合成本地教学材料的 5 条主句和 3 条备用句。各档语速单独设置，MP3、SRT 位于 `data/days/日期/audio/`。有时间戳时同时写入 JSON 字幕。

## 失败处理

每个来源独立超时并限制响应大小，成功解析后更新缓存。任一网络来源失效时优先用有效缓存，再用随源码分发的本地库。每句 TTS 最长等待 24 秒，连续两次失败后跳过其余在线合成。会尝试复用同级、同文、文件名匹配的历史录音，仍不可用时写入空音频引用，由浏览器朗读。设备能否离线朗读取决于系统是否已安装英文语音。

错误日期、损坏的本地课包或场景库不完整会触发校验错误，避免发布不完整课包。执行 `python -m unittest discover -s tests -p "test_*.py"` 和 `npm run check` 可检查生成规则与教材结构。
