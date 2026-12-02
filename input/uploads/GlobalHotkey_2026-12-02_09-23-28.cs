using System;
using System.Runtime.InteropServices;

namespace IndexingService.Hotkeys;

public static class GlobalHotkey
{
    public const int WM_HOTKEY = 0x0312;

    public const uint MOD_ALT = 0x0001;
    public const uint MOD_CONTROL = 0x0002;
    public const uint MOD_SHIFT = 0x0004;

    public const uint VK_I = 0x49;
    public const uint VK_M = 0x4D;
    public const uint VK_2 = 0x32;
	public const uint VK_3 = 0x33;
	public const uint VK_4 = 0x34;
	public const uint VK_8 = 0x38;

    public const int INSERT_ID = 9000;
    public const int MOVE_ID = 9001;
    public const int ALT2_ID = 9002;
	public const int ALT3_ID = 9003;
	public const int ALT4_ID = 9004;
	public const int ALT8_ID = 9005;

    [DllImport("user32.dll")]
    public static extern bool RegisterHotKey(
        IntPtr hWnd,
        int id,
        uint fsModifiers,
        uint vk);

    [DllImport("user32.dll")]
    public static extern bool UnregisterHotKey(
        IntPtr hWnd,
        int id);
}