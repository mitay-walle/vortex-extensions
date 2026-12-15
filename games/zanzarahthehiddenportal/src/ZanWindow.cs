using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using H = System.IntPtr;

// One helper per Vortex launch. Never activate a running session or an unrelated installation.
public static class ZanWindow {
    [StructLayout(LayoutKind.Sequential)] struct Rect { public int l,t,r,b; }
    [StructLayout(LayoutKind.Sequential)] struct MonitorInfo { public int size; public Rect monitor,work; public int flags; }
    [DllImport("user32")] static extern H GetForegroundWindow();
    [DllImport("user32")] static extern H GetLastActivePopup(H h);
    [DllImport("user32")] static extern bool IsWindowEnabled(H h);
    [DllImport("user32")] static extern bool IsWindowVisible(H h);
    [DllImport("user32")] static extern bool IsIconic(H h);
    [DllImport("user32")] static extern bool SetForegroundWindow(H h);
    [DllImport("user32")] static extern void SwitchToThisWindow(H h,bool altTab);
    [DllImport("kernel32")] static extern bool ReadProcessMemory(H process,H address,byte[] buffer,H size,out H count);
    [DllImport("user32")] static extern bool GetWindowRect(H h,out Rect rect);
    [DllImport("user32")] static extern H MonitorFromWindow(H h,int flags);
    [DllImport("user32")] static extern bool GetMonitorInfo(H h,ref MonitorInfo info);
    [DllImport("user32")] static extern int GetWindowLong(H h,int index);
    [DllImport("user32")] static extern bool SetWindowPos(H h,H after,int x,int y,int w,int height,int flags);
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(H h,out uint pid);
    [DllImport("user32")] static extern bool AttachThreadInput(uint a,uint b,bool attach);
    [DllImport("kernel32")] static extern uint GetCurrentThreadId();
    [DllImport("user32")] static extern bool PostMessage(H h,int msg,H w,H l);
    static bool Fullscreen(H h) {
        Rect rect;
        var info=new MonitorInfo { size=Marshal.SizeOf(typeof(MonitorInfo)) };
        return GetMonitorInfo(MonitorFromWindow(h,2),ref info) && GetWindowRect(h,out rect) && rect.Equals(info.monitor);
    }
    static void Activate(H h) {
        H old=GetForegroundWindow();
        if(old==h) return;
        uint pid;
        uint other=GetWindowThreadProcessId(old,out pid), self=GetCurrentThreadId();
        if(!SetForegroundWindow(h) && other!=0 && other!=self && AttachThreadInput(self,other,true)) {
            try { if(GetForegroundWindow()==old) SetForegroundWindow(h); }
            finally { AttachThreadInput(self,other,false); }
        }
        // The normal foreground request can fail when Vortex launches behind
        // another window. Try once, never chase a later user focus change.
        if(old!=H.Zero && GetForegroundWindow()==old && IsWindowVisible(h) &&
           IsWindowEnabled(h) && !IsIconic(h) && GetLastActivePopup(h)==h) {
            try { SwitchToThisWindow(h,false); } catch(EntryPointNotFoundException) {}
        }
        // DirectDraw may still have the launch dialog's deactivation queued.
        if(GetForegroundWindow()==h && !IsIconic(h) && GetLastActivePopup(h)==h) {
            PostMessage(h,0x1c,(H)1,(H)other); // WM_ACTIVATEAPP
            PostMessage(h,6,(H)1,H.Zero);       // WM_ACTIVATE
        }
    }
    // ZZVideo writes a record after each of its first two copies. Only
    // consider this launch's opening movie, never a later story cinematic.
    static int Opening(string file,int pid,DateTime since) {
        try {
            if(File.GetLastWriteTimeUtc(file)<since) return 0;
            using(var f=new FileStream(file,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete)) {
                f.Position=Math.Max(0,f.Length-4096);
                string tail=new StreamReader(f).ReadToEnd();
                string prefix=" pid="+pid+" ";
                int start=tail.LastIndexOf(prefix+"open ",StringComparison.Ordinal);
                if(start<0) return 0;
                string movie=tail.Substring(start);
                if(movie.Split('\n')[0].IndexOf("_i000.",StringComparison.OrdinalIgnoreCase)<0 ||
                   movie.Contains(prefix+"copy frame=2 ") || movie.Contains(prefix+"close frame ")) return -1;
                return movie.Contains(prefix+"copy frame=1 ") ? 1 : 0;
            }
        } catch(IOException) { return 0; }
          catch(UnauthorizedAccessException) { return -1; }
    }
    static bool Matches(H process,int address,params byte[] expected) {
        H count;
        var data=new byte[expected.Length];
        if(!ReadProcessMemory(process,(H)address,data,(H)data.Length,out count) || count!=(H)data.Length) return false;
        for(int i=0;i<data.Length;i++) if(data[i]!=expected[i]) return false;
        return true;
    }
    // Steam 743506 with Overhaul intro skip. Check the update gate and the
    // activation handler before reading their flags. No game memory writes.
    static bool PausedTitle(H process) {
        return (Matches(process,0x4033fd,0x38,0x1d,0x21,0xf4,0x5e,0,0x75,0x1b)
            || Matches(process,0x4033fd,0xe9,0xfe,0xd9,0x23,0,0x90,0x90,0x90))
            && Matches(process,0x4034ef,0xc6,5,0x21,0xf4,0x5e,0,0)
            && Matches(process,0x61fa65,0x31) && Matches(process,0x61fa57,0)
            && Matches(process,0x5c68b4,1) && Matches(process,0x5ef421,1);
    }
    static void ResumeStartup(H h,Process game) {
        // Cold Steam launches can stay fullscreen but never receive activation.
        // Require an untouched startup request and recheck before toggling.
        if(!PausedTitle(game.Handle) || !IsWindowVisible(h) || !IsWindowEnabled(h)
           || IsIconic(h) || GetLastActivePopup(h)!=h || (GetForegroundWindow()!=h && !Fullscreen(h))) return;
        PostMessage(h,6,H.Zero,H.Zero);
        PostMessage(h,0x1c,H.Zero,H.Zero);
        if(game.WaitForExit(180))return;
        uint owner;
        if(GetWindowThreadProcessId(h,out owner)==0 || owner!=game.Id || IsIconic(h)
           || !IsWindowEnabled(h) || GetLastActivePopup(h)!=h)return;
        PostMessage(h,0x1c,(H)1,H.Zero);
        PostMessage(h,6,(H)1,H.Zero);
    }
    static void ResumeOpening(H h) {
        if(GetForegroundWindow()!=h || IsIconic(h) || !IsWindowEnabled(h) || GetLastActivePopup(h)!=h) return;
        // Refresh the game's inactive/active state without switching desktop
        // windows or sending any keys. Only run once after a confirmed stall.
        PostMessage(h,6,H.Zero,H.Zero);
        PostMessage(h,0x1c,H.Zero,H.Zero);
        PostMessage(h,0x1c,(H)1,H.Zero);
        PostMessage(h,6,(H)1,H.Zero);
    }
    static void Watch(Process game) {
        bool started=false, raised=false;
        var clock=Stopwatch.StartNew();
        var since=game.StartTime.ToUniversalTime();
        string log=Path.Combine(Path.GetDirectoryName(game.MainModule.FileName),"ZZVideo.log");
        long first=-1, pausedSince=-1;
        bool watching=true,hadFocus=false;
        H h=H.Zero;
        while(!game.WaitForExit(started?150:60)) {
            if(!started) {
                game.Refresh();
                h=game.MainWindowHandle;
                if(h==H.Zero || !IsWindowVisible(h) || !IsWindowEnabled(h) || IsIconic(h) ||
                   GetLastActivePopup(h)!=h || !String.Equals(game.MainWindowTitle,"Zanzarah",StringComparison.OrdinalIgnoreCase)) continue;
                Thread.Sleep(150);
                if(game.HasExited || !IsWindowEnabled(h) || GetLastActivePopup(h)!=h || IsIconic(h)) continue;
                started=true;
                Activate(h);
                Console.WriteLine("pid={0} foreground={1} fullscreen={2}",game.Id,GetForegroundWindow()==h,Fullscreen(h));
            }
            uint owner;
            if(GetWindowThreadProcessId(h,out owner)==0 || owner!=game.Id) return;
            if(watching) {
                long now=clock.ElapsedMilliseconds;
                int state=now<45000 ? Opening(log,game.Id,since) : -1;
                bool focused=GetForegroundWindow()==h;
                hadFocus|=focused;
                if(state==0 && now<30000 && (focused || !hadFocus) && PausedTitle(game.Handle)) {
                    if(pausedSince<0) pausedSince=now;
                    if(now-pausedSince>=(focused?450:1250)) {
                        watching=false;
                        ResumeStartup(h,game);
                    }
                } else pausedSince=-1;
                if(state<0) watching=false;
                else if(state==1) {
                    if(first<0) first=now;
                    if(now-first>=1200 && GetForegroundWindow()==h) {
                        watching=false;
                        ResumeOpening(h);
                    }
                }
            }
            bool top=GetForegroundWindow()==h && !IsIconic(h) && Fullscreen(h);
            if(top==raised || (top && (GetWindowLong(h,-20)&8)!=0)) continue;
            // Do not resize, move or activate. Undo only a promotion we made.
            if(SetWindowPos(h,top?(H)(-1):(H)(-2),0,0,0,0,0x13)) raised=top;
        }
    }
    public static void Run(string exe,long since) {
        var limit=Stopwatch.StartNew();
        while(limit.Elapsed.TotalSeconds<90) {
            foreach(var game in Process.GetProcessesByName("zanthp")) using(game) {
                try {
                    if(game.StartTime.ToUniversalTime().Ticks/10000-62135596800000L<since ||
                        !String.Equals(game.MainModule.FileName,exe,StringComparison.OrdinalIgnoreCase)) continue;
                    Watch(game);
                    return;
                } catch(InvalidOperationException) { if(!game.HasExited) throw; }
                  catch(System.ComponentModel.Win32Exception) { if(!game.HasExited) throw; }
            }
            Thread.Sleep(200);
        }
    }
}
