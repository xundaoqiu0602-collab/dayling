# Dayling 每日英语 P1.5 · 安卓上手清单

每天先熟悉词块，再精听、跟读、写作，最后闭卷回忆。手机上随时可以换步骤。课程与音频是静态文件，学习记录保存在本机，无需注册或付费数据库。

## GitHub 四步部署

1. **解压并复制全部源码。** 下载 `dayling-p1.5-source.zip`，用 GitHub Desktop 登录并新建仓库，例如 `english-daily-pwa`。将解压内容放到仓库根目录，和 `package.json` 同级能看到 `src`、`data` 和 `.github`。**务必确认隐藏目录 `.github/workflows` 已上传**，里面有 `deploy-pages.yml` 和 `daily-sync.yml`。只上传 ZIP 文件无法触发工作流。
2. **发布为 Public。** 在 GitHub Desktop 写一行提交说明，点「提交到 main」再点「发布仓库」。建议取消私有选项，选 **Public（公开）**，便于使用[免费 GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)。在网页上再次核对两个工作流文件。勿上传个人 JSON 备份、录音、笔记或密钥。
3. **开启 Pages 和工作流权限。** 在仓库 Settings → Pages → Build and deployment → Source 选 **GitHub Actions**。进入 Settings → Actions → General，允许仓库工作流与 GitHub 官方操作，在 **Workflow permissions** 勾选 **Read and write permissions** 并保存。每日任务要向默认分支提交新课程。组织策略或分支保护仍可能限制机器人写入，见 [Actions 权限说明](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository)。
4. **首次运行并安装。** 到 Actions → 发布 Dayling → Run workflow，选默认分支运行。等任务变绿，复制 Pages 的 HTTPS 地址，用手机 Chrome 或 Edge 打开，在「统计设置」或浏览器菜单里选择「安装应用」或「添加到主屏幕」。此后推送默认分支和每日任务都会自动发布。

已有 P1 仓库时，先从原地址导出个人 JSON 备份。保留仓库中自己的历史课包和 `.git`，将源码更新到原仓库。如曾自定义同名课包，先备份自己的 `data`，合并后用 `python scripts/sync_daily.py --enrich-existing --offline` 补充兼容字段并重建索引。无需新建账号或重置 FSRS。

- **手动生成**　Actions → 生成每日课程 → Run workflow，日期留空生成北京时间的明天，也可填写如 `2027-01-03`。已有课程会跳过。默认每天北京时间 21:17 尝试生成次日课程，排队可能延后。
- **已构建静态包**　`dayling-p1.5-pages.zip` 可解压到 HTTPS 静态托管目录。自动发布和定时出课使用源码包。参阅 [Pages 工作流说明](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)。

## 在安卓上安装

- 用 Chrome 或 Edge 打开 `https://你的用户名.github.io/仓库名/`，不要用聊天软件的内置浏览器。进入「统计设置 → 安装到手机主屏幕」。如果看到安装按钮，点它确认。没有按钮时，从浏览器菜单选择「安装应用」或「添加到主屏幕」。参见 [Chrome 安装说明](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=zh-Hans)。
- 从主屏幕打开一次，保持联网直到「统计设置」显示离线包已就绪。第一次跟读请允许麦克风。看到「刷新更新」后，先保存本次录音，再点更新。旧版用户若仍看到旧课，请联网刷新、关闭所有旧标签和安装版，再重新打开。
- **升级前先在旧入口导出 JSON。** 同一网址和浏览器中会继续使用 P0、P1 的本地记录。换手机、浏览器、域名或端口可能需要从 JSON 恢复。尽量固定一个入口，避免用无痕模式。

## 手机导出到笔记软件

- **Notion、Obsidian、备忘录**　点首页右上角「导出与备份」。第一张卡默认是正在看的课程，点「切换课程」可改日期。选「复制」粘贴全文，或下载 `.md` 用 Notion 的 Markdown 导入功能打开。手机端没有文件导入菜单时，可在电脑端导入。表格和勾选框的转换效果由目标应用决定。文件里的属性头是可读文本，不会自动建数据库字段。
- **NotebookLM / Gemini**　到「Notebook 知识源」，选「仅今日」「近 7 天」或「全部已学」，推荐下载 `.txt`。在笔记本里添加来源并选择下载的文件，也可以复制全文粘贴。可尝试提问「按日期归纳我反复听错的表达，并给出五个填空题」。能否直接接收文件取决于目标应用和设备。
- **分享给其他应用**　点「分享文件」唤起系统分享面板。浏览器不支持该文件时改为下载。若下载受限可点「复制」。主动取消分享不会自动下载。文件可能含个人笔记和作答，分享前可展开预览。
- **备份与恢复**　定期点「全量备份与恢复 → 导出 JSON 备份」，把文件存到手机以外的安全位置。导入时先校验，再让你确认。恢复会整体替换记录，不自动合并。录音只在当前页面临时保留，请另行下载。

## 每天怎么练

- **预热**　写作目标优先排在前面。先给 3 个词块评分，再去精听。认读、听音辨词、中译英可以切换，点击「核心词 → 查看答案」可展开词族、搭配与辨析。复现标签根据原句匹配，变形不一定标出。
- **精听与输出**　选一个档位完成一次听写，在跟读页录音或粘贴口语转写。写作时点词块可在光标处插入，完成草稿与自检。最后用 5 道闭卷填空回忆目标表达。步骤条始终可跳转，旧的核心词入口也能打开。
- **今日加练**　首页或自测页点「加练一组」。选听写、跟读或短语。每组 3–5 句或 5 个短语，可以复练当天错听与历史到期句。预生成的池用完后轮转复习，也可主动从 Tatoeba 找新句。只发送本课英文关键词，网络、授权或跨域限制导致取不到句子时回到本地池。
- **统计与调档**　加练只记在所选课程日期，离开后可从已提交的位置继续。统计页总听写正确率含加练，默认关闭「加练成绩计入自适应听力升降级」。开启后仅后续的加练听写进入调档窗口，跟读和短语不调档。错句和生疏词组仍会进入 FSRS。学习日历可筛选已学课或「提前学」。
- **归档**　单日 Markdown 和 Notebook 汇总都会带上已提交的「今日加练记录」。JSON 备份还包含未完成组的题目、进度、设置和自测结果。没有新字段的旧备份也可直接导入。

## 真机自测

- [ ] 从主屏幕打开，看到当日主题。打开旧课后能切回今天。
- [ ] 播放一条精听，切换 0.75×、0.85×、1.0×、1.15×，慢放时音高正常。
- [ ] 听写、写作和笔记输入时，光标、文本与提交按钮可以滚动到键盘上方。
- [ ] 允许麦克风，录 5 秒，停止后原速和慢速回放，下载的录音可打开。
- [ ] 故意听错一题，在「今日到期复习」点「查看答案」并评分；再做两次听写，检查「统计设置」的当前档位和原因。
- [ ] 等离线包就绪，关闭网络，从桌面重开，播放最近课程中的本地 MP3。联网播放一次更早的 MP3，再断网复播。
- [ ] 试一次听音辨词，一键插入写作目标，再交一题闭卷填空。切换日期确认独立保存。
- [ ] 断网做一题加练，重开后继续，核对日历计数、错题队列及调档开关。
- [ ] 导出单日 Markdown 和近七天文本，检查日期、错听句、加练记录、笔记、自检框。试一次原生分享和一次下载。
- [ ] 导出 JSON，另存一份，最好在另一浏览器导入，核对笔记、听写记录、写作、加练进度和复习卡片。

---

## 课程与学习数据

本项目为静态 React、Vite、Tailwind、TypeScript PWA。只有本机开发和 GitHub Actions 构建时使用 Node.js 和 Python。

- [日期索引](data/manifest.json) 按日期升序排列，[每天一份 JSON](data/days/2026-12-26.json)。首页优先取设备日期，当天没有课则展示此前最近的一课。若日期早于全部课包，则展示第一课。学习日历可按主题、日期、笔记查找。
- 内置 2026-12-20 至 2027-01-02 共 14 天独立课程，含 177 个核心词、118 组主课短语、70 组加练短语和 112 段本地 MP3。前 7 天保留 P1 主课，追加词卡信息和加练。新增的 7 天分属科技、职场、健康、媒体、科学、日常生活和社会服务。每天 L1–L5 各一条主句，另有备用句、口语和写作各一道。考试标签表示备考方向。
- [课程类型](src/lib/types.ts) 与 [JSON Schema](data/day.schema.json) 定义只读教材。个人笔记、作答、FSRS 卡片、调档历史与进度存于 localStorage，继续使用 `dayling.p0.v1`。未提交的听写草稿、临时录音和只读教材不在 JSON 备份中。清理网站数据会清除本机记录。
- [复习调度](src/lib/fsrs.ts) 采用 ts-fsrs。给单词和短语评分后排期。错听、提前看过原文或触发降档的句子立即进入复听。按类别和英文文本去重，跨日期按到期时间排序。「忘记 / 模糊 / 认识 / 熟练」对应四档 FSRS 评分。
- [听力规则](src/lib/adaptiveListening.ts) 忽略大小写和标点，以词为单位计算增删改次数，填空只计目标词。最近三次平均正确率低于 60% 或至少两次提前看原文，降一级。否则平均正确率达到 85% 且平均重播不超过一次，升一级。其他情况保持，范围 L1–L5。手动重设难度会清空用于调档的三次窗口，旧日听写仍保留。设置页展示三项指标、档位和理由。
- [口语和写作](src/components/Practice.tsx) 自动保存文字，复制批改提示词会包含双考目标、当日词块、题目和对应稿件。口语转写需粘贴或手输。应用不会自动向模型提交个人内容。
- [导出中心](src/components/ExportCenter.tsx) 中「仅今日」按设备本地日期，「近 7 天」取含今天在内的七个日历日，排除尚未到来的课。「全部已学」包含仅写过笔记的日期。未缓存的旧课在断网时会标出日期，可先导出可用的本机记录，联网后点「重新读取」补齐。

## 离线与更新

Vite 使用相对路径，安装清单、音频和 Service Worker 都以当前仓库子路径为基准。首次联网加载应用外壳、索引和构建时按北京时间截至次日最近的 5 份课包及本地 MP3，不足时用其他样例补足。其余 JSON、MP3 按需缓存，最多 30 份旧课和 20 段旧音频，单文件上限分别为 256 KiB、2 MiB。支持 MP3 分段请求。完整历史仍保存在静态站点上。外链音频直接由 HTML 音频播放器读取，不跨域预取。浏览器英文语音能否离线取决于设备语音包。

## 开发、校验和自动化

本机建议使用带 npm 的 Node.js 24 和 Python 3.12。

```sh
npm ci
npm test
python -m unittest discover -s tests -p "test_*.py"
npm run build
npm run preview
```

打开终端显示的 localhost 地址。修改前端时可以用 `npm run dev`。同一可信 Wi-Fi 下运行 `npm run preview -- --host 0.0.0.0` 可临时检查手机排版。局域网 HTTP 通常不能用麦克风、安装和离线功能，真机验收用 Pages 上的 HTTPS 地址。

[发布工作流](.github/workflows/deploy-pages.yml) 在默认分支推送后测试、构建并仅上传 dist。可手动触发。[每日工作流](.github/workflows/daily-sync.yml) 生成并校验课程，只提交 data，再显式调用发布工作流构建对应的提交，避免依赖机器人的推送触发第二次运行。无需自建服务器。若定时任务被仓库策略停用，在 Actions 页重新启用即可。

```sh
python -m pip install -r scripts/requirements.txt
python scripts/sync_daily.py
python scripts/sync_daily.py --date 2027-01-03 --offline --data-dir .cache/trial
```

[生成器](scripts/sync_daily.py) 使用 10 类共 70 个[细分场景](scripts/scenes)，配合 2,977 个词的[离线词库](scripts/lexicon/NOTICE.md)、210 个场景词块及 162 组补充表达。[课程历史](data/used_history.json) 由静态课包重建，记录主题、单词、短语及句子 ID，不存放个人数据。优先选未用或间隔最久的场景，核心词优先避开近 75 天已用项。70 个主题用尽后会再现，备用短语和练习句可能更早复现。各课至少有 3 个重点词块跨模块复用。

默认从公开源选编词汇、核对短语并筛选 Tatoeba 授权例句。可选 `--inspiration` 从 BBC、VOA、ScienceDaily 与 AWL 统计关键词和短语，不发布新闻全文。Actions 手动勾选参考词频，或在仓库设置的 Actions Variables 中把 `DAYLING_INSPIRATION` 设为 `true` 供定时任务使用。每个来源独立回退至缓存或离线素材。TTS 仅处理本地教材的教学例句，失败时复用同句同级录音或由设备朗读。参数 `--no-sources` 跳过在线教材，`--no-tts` 跳过语音合成，`--offline` 完全离线。详见 [数据源与许可](docs/daily.md)、[第三方依赖声明](public/THIRD_PARTY_NOTICES.txt) 和 [P1.5 变更](docs/P1.5.md)。

## 可选的 Notion 页面同步

本功能默认关闭。只读取静态课包，无法读取手机浏览器内的个人数据。要同步个人笔记和答题内容，请使用上面的单日 Markdown。

1. 创建 Notion 内部连接，授予读取与插入内容权限。将目标数据库共享给该连接，保留一个标题属性。脚本会自动找出标题列的名字。
2. 在运行脚本的本机或私有任务环境中设置 `NOTION_TOKEN` 和 `NOTION_DATABASE_ID`。数据库 ID 用数据库自身的 UUID，不是视图 ID。数据库含多个数据源时再设置 `NOTION_DATA_SOURCE_ID` 指定一个。密钥禁止写进前端、VITE_ 变量、公开仓库或静态课包。
3. 在项目根目录先试运行，再根据需要正式创建。无需额外安装 Python 包。

```sh
python scripts/sync_to_notion.py 2026-12-26 --dry-run
python scripts/sync_to_notion.py 2026-12-26
```

[同步脚本](scripts/sync_to_notion.py) 使用 Notion 的数据库与数据源接口，查询以「Dayling · 日期 · 」开头的页面，已有页面跳过，避免改写手工笔记。修改标题前缀后再次运行可能新建页面。未在默认工作流传递 Notion 密钥。接口参考 [Notion 创建页面](https://developers.notion.com/reference/post-page)。

