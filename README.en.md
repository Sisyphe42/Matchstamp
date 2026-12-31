<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/lockup-en-inverse.svg">
  <img src="brand/lockup-en.svg" alt="Matchstamp" width="310">
</picture>

[简体中文](README.md) · [Open the web app](https://matchstamp.forsisyphe.xyz/) · [Download for Windows or macOS](https://github.com/Sisyphe42/Matchstamp/releases/latest) · [Plugin list](README.md#插件)

Matchstamp keeps match results, notes and links to local recordings together. You can log a match for any game without installing a plugin. The interface is in Simplified Chinese. This guide pairs the labels on screen with their English meanings.

## Log your first match

1. Open the [web app](https://matchstamp.forsisyphe.xyz/) or [run the desktop app](#run-the-desktop-app). If you see **退出演示** (Exit demo), select it to switch to your personal profile.
2. Select **切换游戏** (Switch game) → **添加游戏** (Add game). On a new desktop installation, you can select **添加游戏** directly on the first screen.
3. Enter a name in **游戏名称** (Game name) and select **创建并切换** (Create and switch). Your new game starts with an empty profile.
4. Select **手记一局** (Log a match). Enter a title under **标题**. For **结果** (Result), choose **胜** (Win), **负** (Loss) or **未定** (Undecided). In **笔记** (Notes), write down one play to try next time.
5. Select **保存对局** (Save match). Wait for **已保存到本地** (Saved locally) before closing the tab.

To review a recording, open **媒体** (Media) → **打开录像或截图** (Open video or screenshot). The browser reads the original file locally. Keep the file so you can reconnect it later.

## Back up your profile

**Both the desktop and web versions store profiles in your browser. Browsers can automatically clear site data.** Back up each profile regularly, especially before switching browsers, computers or addresses.

- **Export** — Open **资料与设置** (Profile and settings) → **档案资料** (Profile) → **备份当前档案** (Back up current profile). Keep the JSON file private. It includes notes, bookmarks and media links. Save original recordings and screenshots separately.
- **Restore** — Use **从备份恢复** (Restore from backup) on the same settings page, or **导入旧版备份** (Import an older backup) on the first screen. Review the summary and confirm. Each backup creates a new profile. Reinstall any missing plugins and reconnect your media.
- **Upgrade in place** — Reopen Matchstamp in the same browser profile using the same protocol, host and port. Older profiles migrate automatically. The desktop app, [production site](https://matchstamp.forsisyphe.xyz/) and [development site](https://matchstamp.vercel.app/) have separate storage.

On the web, open **资料与设置** → **软件设置** (App settings) and select **申请持久存储** (Request persistent storage) if available. Keep your backups even if the browser grants the request. Profile backups exclude plugin packages, device settings, credentials and AI model configuration.

## Run the desktop app

Download the matching ZIP from [Releases](https://github.com/Sisyphe42/Matchstamp/releases/latest), compare its SHA-256 digest with the entry in `SHA256SUMS.txt`, then extract it. Matchstamp includes its runtime.

| System | ZIP name contains | Start in the extracted folder |
| --- | --- | --- |
| Windows x64 | `windows-x64` | Double-click `Matchstamp.exe` |
| Mac with Apple silicon | `macos-arm64` | Run `./Matchstamp` in Terminal |
| Mac with an Intel processor | `macos-x64` | Run `./Matchstamp` in Terminal |

For v1.0.0, the Windows executable is unsigned. The Mac executables have ad hoc signatures and have not been notarized by Apple. Check the [release notes](https://github.com/Sisyphe42/Matchstamp/releases/latest) for the build you download.

The app starts a local service and opens [127.0.0.1:4175](http://127.0.0.1:4175/) in your browser by default. Leave the terminal open while using Matchstamp. Press Ctrl+C there to stop the service.

### Install with Scoop on Windows x64

Run these commands in PowerShell with Scoop and Git installed.

```powershell
scoop install https://github.com/Sisyphe42/Matchstamp/releases/latest/download/matchstamp.json
matchstamp
```

To upgrade, stop the service, run `scoop update matchstamp`, then run `matchstamp` again. To remove the program, run `scoop uninstall matchstamp`. Your browser keeps its site data.

## Install plugins and check for updates

On the desktop start screen, choose **下载并安装** (Download and install) next to a game. You can also use **上传插件包** (Upload plugin package) with a `.mspkg` file.

Review the source, version, permissions and SHA-256 digest. Module plugins can access your local profiles. Select the trust checkbox only if you trust the source and have verified the digest. Then select **确认安装** (Confirm installation).

Open **资料与设置** (Profile and settings) → **软件设置** (App settings).

- Under **插件管理** (Plugin manager), check for plugin updates or remove a plugin. Removing a plugin keeps your profiles and media links. Preinstalled web plugins update with the site.
- Under **关于 Matchstamp** (About Matchstamp), select **检查更新** (Check for updates) for the app itself. Scoop installations use the Scoop upgrade command above.

Matchstamp's original code and documentation use the [MIT license](LICENSE). [Brand assets, fonts and third-party components](ASSETS.md) have separate terms. Each plugin documents its own assets and data.
