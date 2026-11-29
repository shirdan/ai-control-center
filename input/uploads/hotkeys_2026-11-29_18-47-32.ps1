Add-Type @"
using System;
using System.Runtime.InteropServices;

public class InputModuleHotkeys {
  [DllImport("user32.dll")]
  public static extern bool RegisterHotKey(IntPtr hWnd, int id, uint fsModifiers, uint vk);

  [DllImport("user32.dll")]
  public static extern bool UnregisterHotKey(IntPtr hWnd, int id);

  [DllImport("user32.dll")]
  public static extern bool GetMessage(out MSG msg, IntPtr hWnd, uint min, uint max);

  [DllImport("user32.dll")]
  public static extern bool TranslateMessage(ref MSG msg);

  [DllImport("user32.dll")]
  public static extern IntPtr DispatchMessage(ref MSG msg);

  [StructLayout(LayoutKind.Sequential)]
  public struct MSG {
    public IntPtr hwnd;
    public uint message;
    public UIntPtr wParam;
    public IntPtr lParam;
    public uint time;
    public int x;
    public int y;
  }
}
"@

$MOD_CONTROL = 0x0002
$MOD_ALT = 0x0001

$VK_U = 0x55
$VK_S = 0x53
$VK_Y = 0x59

$WM_HOTKEY = 0x0312

$okU = [InputModuleHotkeys]::RegisterHotKey(
  [IntPtr]::Zero, 1, ($MOD_CONTROL -bor $MOD_ALT), $VK_U
)

$okS = [InputModuleHotkeys]::RegisterHotKey(
  [IntPtr]::Zero, 2, ($MOD_CONTROL -bor $MOD_ALT), $VK_S
)

$okY = [InputModuleHotkeys]::RegisterHotKey(
  [IntPtr]::Zero, 3, ($MOD_CONTROL -bor $MOD_ALT), $VK_Y
)

if (!$okU -or !$okS -or !$okY) {

  [InputModuleHotkeys]::UnregisterHotKey([IntPtr]::Zero, 1) | Out-Null
  [InputModuleHotkeys]::UnregisterHotKey([IntPtr]::Zero, 2) | Out-Null
  [InputModuleHotkeys]::UnregisterHotKey([IntPtr]::Zero, 3) | Out-Null

  [Console]::Error.WriteLine(
    "Could not register all hotkeys. They may be used by another application."
  )

  exit 1
}

[Console]::Error.WriteLine("U, S and Y hotkeys registered successfully.")

try {

  $msg = New-Object InputModuleHotkeys+MSG

  while ([InputModuleHotkeys]::GetMessage(
    [ref]$msg, [IntPtr]::Zero, 0, 0
  )) {

    if ($msg.message -eq $WM_HOTKEY) {

      if ($msg.wParam.ToUInt32() -eq 1) {
        [Console]::WriteLine("U")
        [Console]::Out.Flush()
      }

      if ($msg.wParam.ToUInt32() -eq 2) {
        [Console]::WriteLine("S")
        [Console]::Out.Flush()
      }

      if ($msg.wParam.ToUInt32() -eq 3) {
        [Console]::WriteLine("Y")
        [Console]::Out.Flush()
      }
    }

    [InputModuleHotkeys]::TranslateMessage([ref]$msg) | Out-Null
    [InputModuleHotkeys]::DispatchMessage([ref]$msg) | Out-Null
  }

} finally {

  [InputModuleHotkeys]::UnregisterHotKey([IntPtr]::Zero, 1) | Out-Null
  [InputModuleHotkeys]::UnregisterHotKey([IntPtr]::Zero, 2) | Out-Null
  [InputModuleHotkeys]::UnregisterHotKey([IntPtr]::Zero, 3) | Out-Null
}
