<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/lockup-en-inverse.svg">
  <img src="brand/lockup-en.svg" alt="Matchstamp" width="310">
</picture>

[简体中文](README.md) · [Open the web app](https://matchstamp.forsisyphe.xyz/) · [Download for Windows or macOS](https://github.com/Sisyphe42/Matchstamp/releases/latest) · [Plugin list](README.md#插件)

Matchstamp keeps match results, notes and links to local recordings together. You can log a match for any game without installing a plugin.

## Switch to English

Matchstamp starts in Simplified Chinese. Select **English** in the tutorial panel on the overview page, or open **资料与设置** (Settings) → **软件设置** (App settings) → **软件语言** (App language) and choose **English**. If you see the game selection screen, use the language menu at the top. To switch back, choose **简体中文**.

All profiles on the same site in this browser share the setting. Open windows update immediately. If your browser blocks storage, the change applies only to the current window. Profile backups exclude this preference. Clearing site data restores Simplified Chinese. Plugins may offer separate language settings. Profile names, notes and saved suggestions keep their original text.

## Log your first match

1. Open the [web app](https://matchstamp.forsisyphe.xyz/) or [run the desktop app](#run-the-desktop-app). If you see **Exit demo**, select it to switch to your personal profile.
2. Select **Switch game** → **Add game**. On a new desktop installation, you can select **Add game** directly on the first screen.
3. Enter a name in **Game name** and select **Create and switch**. Your new game starts with an empty profile.
4. Select **Log a match**. Enter a **Title**. For **Result**, choose **Win**, **Loss** or **Undecided**. In **Notes**, write down one play to try next time.
5. Select **Save match**. Wait for **Saved locally** before closing the tab.

To review a recording, open **Media** → **Open media** and choose a video or screenshot. The browser reads the original file locally. Keep the file so you can reconnect it later.

## Back up your profile

**Desktop profiles stay in the app’s own web view. Web profiles stay in the current browser. Browsers can automatically clear site data.** Back up each profile regularly, especially before switching browsers, computers or addresses.

- **Export** — Open **Settings** → **Profile** → **Back up current profile**. Keep the JSON file private. It includes notes, bookmarks and media links. Save original recordings and screenshots separately.
- **Restore** — Use **Restore from backup** on the same settings page, or **Import an older backup** on the first screen. Review the summary and confirm. Each backup creates a new profile. Reinstall any missing plugins and reconnect your media.
- **Upgrade in place** — Reopen Matchstamp in the same browser profile using the same protocol, host and port. Older profiles migrate automatically. The desktop app, [production site](https://matchstamp.forsisyphe.xyz/) and [development site](https://matchstamp.vercel.app/) have separate storage.

On the web, open **Settings** → **App settings** and select **Request persistent storage** if available. Keep your backups even if the browser grants the request. Profile backups exclude plugin packages, device settings, credentials and AI model configuration.

## Run the desktop app

Download the matching ZIP from [Releases](https://github.com/Sisyphe42/Matchstamp/releases/latest), compare its SHA-256 digest with the entry in `SHA256SUMS.txt`, then extract it. Matchstamp includes its runtime.

| System | ZIP name contains | Start in the extracted folder |
| --- | --- | --- |
| Windows x64 | `windows-x64` | Double-click `Matchstamp.exe` |
| Mac with Apple silicon | `macos-arm64` | Double-click `Matchstamp.app` |
| Mac with an Intel processor | `macos-x64` | Double-click `Matchstamp.app` |

The Windows executable is unsigned. The Mac executables have ad hoc signatures and have not been notarized by Apple. Check the [release notes](https://github.com/Sisyphe42/Matchstamp/releases/latest) for the build you download.

Close the desktop window to hide it. Right-click the tray or menu bar icon to see the app version and installed plugin count. **Lightweight mode** releases the web view and its cache while keeping profiles and plugins on disk. Choose **Open main window** to return or **Quit Matchstamp** to stop the service.

Matchstamp follows your system's color scheme by default. Choose **Settings → App settings → Color mode** to keep a light or dark theme. The tray panel uses the same theme and language as the main window.

### Open the desktop app in a browser

Select the globe on the first screen or open **Settings → App settings → Browser access**. Access starts off. Choose **Local** for this computer or **LAN** for a trusted network. Copy the appropriate link to the browser. HTTP traffic is unencrypted. Keep the full link private. Rotating the key, changing scope or port, or restarting the app expires previous links and sessions.

To recover profiles from an earlier version, open the local link in the original browser profile and use the original port (4175 by default). Back up each profile there and import it in the desktop window to move it. Each browser stores its own profiles and plugins. Model settings, MCP, software updates and local directories stay in the desktop window.

### Install with Scoop on Windows x64

Run these commands in PowerShell with Scoop and Git installed.

```powershell
scoop install https://github.com/Sisyphe42/Matchstamp/releases/latest/download/matchstamp.json
matchstamp
```

To upgrade, stop the service, run `scoop update matchstamp`, then run `matchstamp` again. To remove the program, run `scoop uninstall matchstamp`. Scoop keeps profiles, plugins, cache and settings under `persist\matchstamp\data` in its root. The standalone app uses `%LOCALAPPDATA%\Matchstamp`. Copy the active path in app settings. Browser data belongs to the original browser and address.

## Install plugins and check for updates

On the desktop start screen, choose **Download and install** next to a game. You can also use **Upload plugin package** with a `.mspkg` file.

Matchstamp verifies the package and checks compatibility automatically. Review the source and permissions, then select **Confirm installation**. Modules can access your local profiles. If the package cannot be matched to the catalog, a module also requires your explicit trust.

Open **Settings** → **App settings**.

- Under **Plugin manager**, check for plugin updates or remove a plugin. Removing a plugin keeps your profiles and media links. Preinstalled web plugins update with the site.
- Under **About Matchstamp**, select **Check for updates** for the app itself. Scoop installations use the Scoop upgrade command above.

Matchstamp's original code and documentation use the [MIT license](LICENSE). [Brand assets, fonts and third-party components](ASSETS.md) have separate terms. Each plugin documents its own assets and data.
