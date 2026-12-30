# Starts a program on a desktop of its own, so its windows are never seen and never take the focus. Waits until it ends.
# Usage: hidden.ps1 <program> <arguments as one line>
param([string]$Program, [string]$Line)
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class HiddenDesktop {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct StartupInfo {
    public int cb; public string reserved, desktop, title;
    public int x, y, width, height, columns, rows, fill, flags;
    public short show, reserved2; public IntPtr reserved3, input, output, error;
  }
  [StructLayout(LayoutKind.Sequential)]
  struct ProcessInfo { public IntPtr process, thread; public int pid, tid; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern IntPtr CreateDesktopW(string name, IntPtr device, IntPtr mode, int flags, uint access, IntPtr security);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool CreateProcessW(string app, string line, IntPtr a, IntPtr b, bool inherit, uint flags, IntPtr env, string dir, ref StartupInfo start, out ProcessInfo info);
  [DllImport("kernel32.dll")]
  static extern uint WaitForSingleObject(IntPtr handle, uint ms);
  public static void Run(string program, string line) {
    const string name = "prose-tests";
    if (CreateDesktopW(name, IntPtr.Zero, IntPtr.Zero, 0, 0x10000000, IntPtr.Zero) == IntPtr.Zero) throw new System.ComponentModel.Win32Exception();
    var start = new StartupInfo { desktop = name };
    start.cb = Marshal.SizeOf(start);
    ProcessInfo info;
    if (!CreateProcessW(program, "\"" + program + "\" " + line, IntPtr.Zero, IntPtr.Zero, false, 0, IntPtr.Zero, null, ref start, out info)) throw new System.ComponentModel.Win32Exception();
    WaitForSingleObject(info.process, 0xFFFFFFFF);
  }
}
'@
[HiddenDesktop]::Run($Program, $Line)
