using System;
using System.Collections.Generic;
using System.IO;
using System.Text.RegularExpressions;
using System.Windows.Forms;

using IndexingService.Parser;
using IndexingService.Routing;
using IndexingService.Hotkeys;
using IndexingService.Win32;
using System.Runtime.InteropServices;
using System.Text;
using IndexingService.Registration;

namespace IndexingService;

public partial class Form1 : Form
{
	//fixes for notepad++//
	[DllImport("user32.dll")]
	private static extern bool EnumChildWindows(
		IntPtr hWndParent,
		EnumWindowsProc lpEnumFunc,
		IntPtr lParam);

	private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

	[DllImport("user32.dll", CharSet = CharSet.Auto)]
	private static extern int SendMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);
	
	[DllImport("user32.dll")]
	private static extern IntPtr GetForegroundWindow();
	
	[DllImport("user32.dll", CharSet = CharSet.Auto)]
	private static extern int GetClassName(
		IntPtr hWnd,
		StringBuilder lpClassName,
		int nMaxCount);

	private const int WM_PASTE = 0x0302;
	//fixes for notepad++//

    private static readonly string ShortcutFile =
        Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "data", "shortcuts.map");

    // FULL BASE DIRECTORIES
    private static readonly string LogBaseDir = @"C:\Users\sid\Desktop\opt\2026\log\00_notelog\02";

    private static readonly string RecBaseDir = @"C:\Users\sid\Desktop\opt\2026\surrounding\notes\00";

    private static readonly string TempDir = @"C:\Users\sid\Desktop\opt\2026\log\00_notelog";
	
	private static readonly string LinkDir = @"C:\Users\sid\Desktop\opt\2026\surrounding\notes";

    private static readonly string TempFile = Path.Combine(TempDir, "temp_capture.txt");
	
	private static readonly string LinkFile = Path.Combine(LinkDir, "links.txt");

    private static readonly Regex IndexRegex = new(@"^[A-Za-z][A-Za-z0-9_/\\]*");

    public Form1()
    {
        InitializeComponent();

        Directory.CreateDirectory(LogBaseDir);
        Directory.CreateDirectory(RecBaseDir);
        Directory.CreateDirectory(TempDir);

        ShortcutRegistry.Load(ShortcutFile);

        Load += (_, _) =>
        {
            Hide();
            ShowInTaskbar = false;
        };
    }
	
	private IntPtr FindScintilla(IntPtr parent)
	{
		IntPtr result = IntPtr.Zero;

		EnumChildWindows(parent, (hWnd, lParam) =>
		{
			var sb = new StringBuilder(256);
			GetClassName(hWnd, sb, 256);

			if (sb.ToString() == "Scintilla")
			{
				result = hWnd;
				return false;
			}

			return true;
		}, IntPtr.Zero);

		return result;
	}
	
	private static void DebugLog(string message)
{
    try
    {
        Console.WriteLine(message);

        File.AppendAllText(
            TempFile,
            $"[DEBUG {DateTime.Now:HH:mm:ss}] {message}{Environment.NewLine}");
    }
    catch
    {
        // never crash on logging
    }
}

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);

        GlobalHotkey.RegisterHotKey(
            Handle,
            GlobalHotkey.INSERT_ID,
            GlobalHotkey.MOD_CONTROL | GlobalHotkey.MOD_SHIFT,
            GlobalHotkey.VK_I);

        GlobalHotkey.RegisterHotKey(
            Handle,
            GlobalHotkey.MOVE_ID,
            GlobalHotkey.MOD_CONTROL | GlobalHotkey.MOD_SHIFT,
            GlobalHotkey.VK_M);

        GlobalHotkey.RegisterHotKey(
            Handle,
            GlobalHotkey.ALT2_ID,
            GlobalHotkey.MOD_CONTROL | GlobalHotkey.MOD_SHIFT,
            GlobalHotkey.VK_2);

        GlobalHotkey.RegisterHotKey(
            Handle,
            GlobalHotkey.ALT3_ID,
            GlobalHotkey.MOD_CONTROL | GlobalHotkey.MOD_SHIFT,
            GlobalHotkey.VK_3);

        GlobalHotkey.RegisterHotKey(
            Handle,
            GlobalHotkey.ALT4_ID,
            GlobalHotkey.MOD_CONTROL | GlobalHotkey.MOD_SHIFT,
            GlobalHotkey.VK_4);
		
		GlobalHotkey.RegisterHotKey(
			Handle,
			GlobalHotkey.ALT8_ID,
			GlobalHotkey.MOD_CONTROL | GlobalHotkey.MOD_SHIFT,
			GlobalHotkey.VK_8);	
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        GlobalHotkey.UnregisterHotKey(Handle, GlobalHotkey.INSERT_ID);
        GlobalHotkey.UnregisterHotKey(Handle, GlobalHotkey.MOVE_ID);
        GlobalHotkey.UnregisterHotKey(Handle, GlobalHotkey.ALT2_ID);
        GlobalHotkey.UnregisterHotKey(Handle, GlobalHotkey.ALT3_ID);
        GlobalHotkey.UnregisterHotKey(Handle, GlobalHotkey.ALT4_ID);
		GlobalHotkey.UnregisterHotKey(Handle, GlobalHotkey.ALT8_ID);

        base.OnFormClosing(e);
    }

    protected override void WndProc(ref Message m)
    {
        const int WM_HOTKEY = 0x0312;

        if (m.Msg == WM_HOTKEY)
        {
            int id = m.WParam.ToInt32();

            if (id == GlobalHotkey.INSERT_ID)
                InsertShortcut("CTRL+SHIFT+I");

            if (id == GlobalHotkey.MOVE_ID)
                ProcessClipboard();

            if (id == GlobalHotkey.ALT2_ID)
                InsertShortcut("CTRL+SHIFT+2");

            if (id == GlobalHotkey.ALT3_ID)
                InsertShortcut("CTRL+SHIFT+3");

            if (id == GlobalHotkey.ALT4_ID)
                InsertShortcut("CTRL+SHIFT+4");
			 
            if (id == GlobalHotkey.ALT8_ID)
				ProcessBulkInlineIndexing();
        }

        base.WndProc(ref m);
    }

	private void InsertShortcut(string shortcut)
	{
		try
		{
			string text = ShortcutRegistry.Get(shortcut);

			if (string.IsNullOrWhiteSpace(text))
				return;

			string backup = null;

			if (Clipboard.ContainsText())
				backup = Clipboard.GetText();

			Clipboard.SetText(text);

			IntPtr hwnd = GetForegroundWindow();

			var sb = new StringBuilder(256);
			GetClassName(hwnd, sb, 256);

			string cls = sb.ToString();

			if (cls.Contains("Notepad++"))
			{
				IntPtr scintilla = FindScintilla(hwnd);

				if (scintilla != IntPtr.Zero)
				{
					SendMessage(scintilla, WM_PASTE, IntPtr.Zero, IntPtr.Zero);
				}
				else
				{
					SendKeys.SendWait("^v");
				}
			}
			else
			{
				SendKeys.SendWait("^v");
			}

			if (!string.IsNullOrEmpty(backup))
				Clipboard.SetText(backup);
		}
		catch
		{
			// silent fail
		}
	}
	
private static string StripGates(string text)
{
    const string baseGate = @"\idx_srvc0000000000000000000000000a";
    const string logGate  = @"\idx_srvc0000000000000000000000000al";
    const string recGate  = @"\idx_srvc0000000000000000000000000ar";

    if (string.IsNullOrEmpty(text))
        return text;

    // IMPORTANT: only remove tokens, preserve EVERYTHING else exactly
    return text
        .Replace(recGate, "")
        .Replace(logGate, "")
        .Replace(baseGate, "");
}

private void ProcessBulkInlineIndexing()
{
    try
    {
        if (!Clipboard.ContainsText())
            return;

        string text = Clipboard.GetText(TextDataFormat.Text) ?? "";

        const string start = "(::";
        const string end = "::)";

        List<string> extracted = new List<string>();

        int index = 0;

        // =========================
        // 1. EXTRACTION ONLY
        // =========================
        while (true)
        {
            int s = text.IndexOf(start, index);
            if (s == -1) break;

            int e = text.IndexOf(end, s + start.Length);
            if (e == -1) break;

            string value = text.Substring(
                s + start.Length,
                e - (s + start.Length)
            ).Trim();

            extracted.Add(value);

            index = e + start.Length;
        }

        if (extracted.Count == 0)
        {
            return;
        }

        // =========================
        // 2. WRITE TO FILE ONLY
        // =========================
        File.AppendAllLines(LinkFile, extracted);

        // =========================
        // 3. POPUP
        // =========================
        PopupService.ShowIndexComplete(extracted.Count);
    }
    catch (Exception ex)
    {
    }
}

private void ProcessClipboard()
{
    string text;

    try
    {
        if (!Clipboard.ContainsText())
            return;

        // IMPORTANT: preserve raw formatting exactly as clipboard provides
        text = Clipboard.GetText(TextDataFormat.Text);
    }
    catch
    {
        return;
    }

    if (string.IsNullOrWhiteSpace(text))
        return;

    const string baseGate = @"\idx_srvc0000000000000000000000000a";
    const string logGate  = @"\idx_srvc0000000000000000000000000al";
    const string recGate  = @"\idx_srvc0000000000000000000000000ar";

    bool isRec  = text.Contains(recGate);
    bool isLog  = text.Contains(logGate);
    bool isBase = text.Contains(baseGate);

    string cleaned = StripGates(text);

    // -------------------------
    // TEMP CASE (NO GATE FOUND)
    // -------------------------
    if (!isRec && !isLog && !isBase)
    {
        File.AppendAllText( TempFile, cleaned + Environment.NewLine);

        return;
    }

    // -------------------------
    // ROUTING (RAW TEXT PRESERVED)
    // -------------------------
    if (isRec)
    {
        FileRouter.AppendBlock(RecBaseDir, "rec", cleaned + Environment.NewLine );
		PopupService.ShowMoveComplete("Clipboard", "REC");
    }
    else
    {
        FileRouter.AppendBlock(LogBaseDir, "log", cleaned + Environment.NewLine );
		PopupService.ShowMoveComplete("Clipboard", "LOG");
    }
}

    private static bool StartsWithIndex(string line)
    {
        if (string.IsNullOrWhiteSpace(line))
            return false;

        line = line.Trim();

        if (line.StartsWith(@"\idx_srvc"))
            return false;

        return IndexRegex.IsMatch(line);
    }

    private bool IsValidKey(string key)
    {
        if (string.IsNullOrWhiteSpace(key))
            return false;

        return Regex.IsMatch(key.Trim(), @"^[a-zA-Z]+_?[0-9]+$");
    }
	
	private static string ReplaceFirst(string text, string search, string replace)
	{
		int pos = text.IndexOf(search);
		if (pos < 0) return text;

		return text.Substring(0, pos)
			 + replace
			 + text.Substring(pos + search.Length);
	}
}