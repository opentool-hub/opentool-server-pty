// Keep existing Windows builds using the generic Opentoolfile self-contained.
if (process.platform === "win32") {
  require("child_process").execFileSync(
    "powershell.exe",
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", `${__dirname}/bundle-node-windows.ps1`],
    { stdio: "inherit" },
  );
}
