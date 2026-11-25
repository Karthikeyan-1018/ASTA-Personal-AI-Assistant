# ASTA Desktop (Windows)

ASTA Desktop opens the existing React/Vite frontend in a native Electron window,
starts the FastAPI backend when it is not already running, waits for both sides
to become ready, and stops only the processes it launched when the app closes.

## Requirements for this local desktop build

- Windows 10 or later
- The ASTA project folder with its `.env` file
- The project Python environment at `venv\Scripts\python.exe`
- PostgreSQL configured for ASTA and started before opening the app
- Node.js and frontend dependencies for development mode

The first packaged build is intended for the ASTA computer and uses the
existing Python environment and local configuration. It does not bundle the
Python ML/voice stack, PostgreSQL, API keys, or model files into the installer.

## Run the desktop app from source

From PowerShell:

```powershell
cd C:\Asta\desktop
npm install
npm start
```

The app starts the local backend on port `18762` and the Vite frontend on port
`18761`. These dedicated ports avoid the common `8000` and `5173` ports used by
other projects. The desktop app only reuses a backend that identifies itself
as ASTA on port `18762`.

When the desktop app starts, it also tries to start the mobile HTTPS sync server
on port `8443`. It starts only on the Wi-Fi name approved by the mobile LAN setup
script, retries while that Wi-Fi is unavailable, and stops the server if the
laptop leaves that Wi-Fi. Mobile sync requires the one-time elevated firewall
setup in `scripts/setup_asta_mobile_lan.ps1`; failures are logged under the
ASTA desktop user data folder in `logs/mobile-sync.log`.

## Build a Windows installer

```powershell
cd C:\Asta\desktop
npm run package:win
```

The installer is written to `desktop\release`. The desktop executable serves
the packaged frontend locally and starts the Python backend from the selected
ASTA project folder. If the project is not in `C:\Asta`, the app asks you to
select the folder containing `backend`, `venv`, and `.env`.

The frontend is served from `http://localhost:18761` and connects to the local
ASTA backend at `http://localhost:18762`. The frontend uses a desktop-only Vite
mode so its packaged API URL does not point at the standard development port.

## Enable ASTA workspace tools

The tool catalogue is controlled by the backend's `C:\Asta\.env`. To enable
manual filesystem actions on the Tools page with the workspace root limited to
`C:\Asta`, use:

```env
TOOL_OS_AUTOMATION_ENABLED=true
TOOL_FILESYSTEM_ENABLED=true
TOOL_WORKSPACE_ROOTS=C:\Asta
```

Restart ASTA Desktop after changing these values. The Tools page will then
show the approved-root filesystem actions as available. Read-only operations
run immediately; file creation, updates, moves, renames, and directory creation
still require confirmation. ASTA has no filesystem delete tool. Application
launching, keyboard and mouse input, and clipboard access remain separately
disabled unless explicitly configured. Chat-driven tool calls are a separate
opt-in (`TOOL_CALLING_ENABLED=true`); they remain disabled in the default
desktop configuration.
