// OPR X PC Cleaner — a tiny Windows app. Open source: https://github.com/OPTAXER/opr-x-tools
// The engine runs a private web server on 127.0.0.1 and shows its UI in an Edge app window.
// Every API call needs a random secret token, and only files found by a scan can be deleted.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

[assembly: AssemblyTitle("OPR X PC Cleaner")]
[assembly: AssemblyDescription("Free PC cleaner by OPR X Tools")]
[assembly: AssemblyCompany("OPR X Tools")]
[assembly: AssemblyProduct("OPR X PC Cleaner")]
[assembly: AssemblyCopyright("OPR X Tools")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

class Item { public string Id, Path, Mode; public long Size; public DateTime Modified; }

class Cat {
  public string Id, Name, Desc, Icon, Pattern = "*", Note;
  public bool Admin, Checked = true, CleanDirs = true, Recurse = true;
  public double MinAgeHours;
  public Func<List<string>> Roots;
}

class Job {
  public string Id, Kind, Phase = "Starting…";
  public volatile bool Done, Cancel;
  public long Count, Bytes, Total;
  public object Result; public string Error;
}

static class App {
  public const string Version = "1.0.0";
  public const string Site = "https://optaxer.github.io/opr-x-tools/";
  const string UpdateUrl = Site + "tools/pc-cleaner/version.json";

  static string token, baseUrl, dataDir;
  static int port;
  static HttpListener http;
  static DateTime lastPing = DateTime.UtcNow, started = DateTime.UtcNow;
  static bool everPinged;
  static readonly object Lk = new object();
  static readonly Dictionary<string, Item> items = new Dictionary<string, Item>();
  static readonly Dictionary<string, Job> jobs = new Dictionary<string, Job>();
  static readonly Dictionary<string, List<string>> catRoots = new Dictionary<string, List<string>>();
  static long nextId;
  static readonly JavaScriptSerializer J = new JavaScriptSerializer { MaxJsonLength = int.MaxValue, RecursionLimit = 256 };
  static bool isAdmin;
  static Mutex mutex;

  // ---------------- entry ----------------
  [STAThread]
  static void Main() {
    isAdmin = new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator);
    dataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "OPRX", "PCCleaner");
    Directory.CreateDirectory(dataDir);
    string inst = Path.Combine(dataDir, "instance.txt");
    bool created;
    mutex = new Mutex(true, "OPRX_PC_Cleaner_" + Environment.UserName, out created);
    if (!created) { // already running → just show its window again
      try { var p = File.ReadAllText(inst).Trim(); if (p.StartsWith("http://127.0.0.1:")) { OpenWindow(p); return; } } catch { }
      MessageBox.Show("OPR X PC Cleaner is already running.", "OPR X PC Cleaner"); return;
    }
    try {
      ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072; // TLS 1.2 for update checks
      var rnd = new byte[24]; using (var r = RandomNumberGenerator.Create()) r.GetBytes(rnd);
      token = BitConverter.ToString(rnd).Replace("-", "").ToLowerInvariant();
      StartServer();
      baseUrl = "http://127.0.0.1:" + port + "/?t=" + token;
      File.WriteAllText(inst, baseUrl);
      OpenWindow(baseUrl);
      // stay alive while the window pings us
      while (true) {
        Thread.Sleep(1500);
        var idle = DateTime.UtcNow - lastPing;
        if (everPinged && idle.TotalSeconds > 15) break;
        if (!everPinged && (DateTime.UtcNow - started).TotalSeconds > 120) break;
      }
    } catch (Exception ex) {
      MessageBox.Show("OPR X PC Cleaner could not start:\n\n" + ex.Message, "OPR X PC Cleaner", MessageBoxButtons.OK, MessageBoxIcon.Error);
    } finally {
      try { File.Delete(inst); } catch { }
      try { if (http != null) http.Stop(); } catch { }
    }
  }

  static void OpenWindow(string url) {
    string[] browsers = {
      Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86) + @"\Microsoft\Edge\Application\msedge.exe",
      Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles) + @"\Microsoft\Edge\Application\msedge.exe",
      Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData) + @"\Google\Chrome\Application\chrome.exe",
      Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles) + @"\Google\Chrome\Application\chrome.exe",
      Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86) + @"\Google\Chrome\Application\chrome.exe" };
    string profile = Path.Combine(dataDir, "window");
    foreach (var b in browsers) {
      if (!File.Exists(b)) continue;
      Process.Start(new ProcessStartInfo(b, "--app=\"" + url + "\" --user-data-dir=\"" + profile + "\" --no-first-run --no-default-browser-check --disable-sync --autoplay-policy=no-user-gesture-required --window-size=1240,860") { UseShellExecute = false });
      return;
    }
    Process.Start(url); // fallback: default browser
  }

  // ---------------- web server ----------------
  static void StartServer() {
    var rng = new Random();
    for (int i = 0; i < 40; i++) {
      port = rng.Next(41000, 49000);
      try { http = new HttpListener(); http.Prefixes.Add("http://127.0.0.1:" + port + "/"); http.Start(); break; }
      catch { http = null; }
    }
    if (http == null) throw new Exception("No free local port.");
    var t = new Thread(() => {
      while (http.IsListening) {
        HttpListenerContext c;
        try { c = http.GetContext(); } catch { break; }
        ThreadPool.QueueUserWorkItem(_ => { try { Handle(c); } catch (Exception ex) { try { Send(c, 500, Obj("error", ex.Message)); } catch { } } });
      }
    }) { IsBackground = true };
    t.Start();
  }

  static Dictionary<string, object> Obj(params object[] kv) { var d = new Dictionary<string, object>(); for (int i = 0; i + 1 < kv.Length; i += 2) d[(string)kv[i]] = kv[i + 1]; return d; }

  static void Send(HttpListenerContext c, int code, object o) { SendRaw(c, code, Encoding.UTF8.GetBytes(J.Serialize(o)), "application/json; charset=utf-8"); }
  static void SendRaw(HttpListenerContext c, int code, byte[] b, string type) {
    c.Response.StatusCode = code; c.Response.ContentType = type;
    c.Response.Headers["Cache-Control"] = "no-store";
    c.Response.Headers["X-Content-Type-Options"] = "nosniff";
    c.Response.ContentLength64 = b.Length; c.Response.OutputStream.Write(b, 0, b.Length); c.Response.Close();
  }
  static byte[] Res(string name) {
    using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream(name)) {
      if (s == null) return null; var m = new MemoryStream(); s.CopyTo(m); return m.ToArray();
    }
  }

  static void Handle(HttpListenerContext c) {
    var req = c.Request;
    // Block DNS-rebinding and other websites: host must be exactly ours.
    if (req.Headers["Host"] != "127.0.0.1:" + port) { SendRaw(c, 403, new byte[0], "text/plain"); return; }
    string path = req.Url.AbsolutePath;

    if (path == "/" && req.HttpMethod == "GET") {
      if (req.QueryString["t"] != token) { SendRaw(c, 403, Encoding.UTF8.GetBytes("Forbidden"), "text/plain"); return; }
      var html = Encoding.UTF8.GetString(Res("ui.html")).Replace("__TOKEN__", token).Replace("__VERSION__", Version);
      SendRaw(c, 200, Encoding.UTF8.GetBytes(html), "text/html; charset=utf-8"); return;
    }
    if (req.HttpMethod == "GET" && (path == "/tool.css" || path == "/sfx.js" || path == "/intro.js" || path == "/icon.png" || path == "/logo-512.webp")) {
      var b = Res(path.Substring(1)); var type = path.EndsWith(".css") ? "text/css" : path.EndsWith(".js") ? "text/javascript" : path.EndsWith(".webp") ? "image/webp" : "image/png";
      SendRaw(c, b == null ? 404 : 200, b ?? new byte[0], type); return;
    }
    if (!path.StartsWith("/api/")) { SendRaw(c, 404, new byte[0], "text/plain"); return; }
    if (req.Headers["X-OPRX-Token"] != token) { Send(c, 403, Obj("error", "bad token")); return; }

    Dictionary<string, object> body = new Dictionary<string, object>();
    if (req.HttpMethod == "POST") {
      using (var r = new StreamReader(req.InputStream, Encoding.UTF8)) { var s = r.ReadToEnd(); if (s.Length > 0) body = J.Deserialize<Dictionary<string, object>>(s); }
    }
    lastPing = DateTime.UtcNow; everPinged = true;
    switch (path) {
      case "/api/ping": Send(c, 200, Obj("ok", true)); return;
      case "/api/bye": lastPing = DateTime.UtcNow.AddSeconds(-11); Send(c, 200, Obj("ok", true)); return;
      case "/api/info": Send(c, 200, Info()); return;
      case "/api/categories": Send(c, 200, Cats().Select(k => Obj("id", k.Id, "name", k.Name, "desc", k.Desc, "icon", k.Icon, "admin", k.Admin, "checked", k.Checked, "note", k.Note)).ToList()); return;
      case "/api/start": Send(c, 200, Obj("job", StartJob(Str(body, "kind"), body))); return;
      case "/api/job": {
        Job j; lock (Lk) jobs.TryGetValue(req.QueryString["id"] ?? "", out j);
        if (j == null) { Send(c, 404, Obj("error", "no job")); return; }
        Send(c, 200, Obj("done", j.Done, "phase", j.Phase, "count", j.Count, "bytes", j.Bytes, "total", j.Total, "error", j.Error, "result", j.Done ? j.Result : null)); return;
      }
      case "/api/cancel": { Job j; lock (Lk) jobs.TryGetValue(Str(body, "id"), out j); if (j != null) j.Cancel = true; Send(c, 200, Obj("ok", true)); return; }
      case "/api/action": Send(c, 200, Action(Str(body, "name"), body)); return;
      case "/api/update": Send(c, 200, CheckUpdate()); return;
    }
    Send(c, 404, Obj("error", "unknown"));
  }

  static string Str(Dictionary<string, object> d, string k) { object v; return d != null && d.TryGetValue(k, out v) && v != null ? v.ToString() : ""; }
  static List<string> StrList(Dictionary<string, object> d, string k) {
    object v; var o = new List<string>();
    if (d != null && d.TryGetValue(k, out v) && v is System.Collections.IEnumerable && !(v is string)) foreach (var x in (System.Collections.IEnumerable)v) if (x != null) o.Add(x.ToString());
    return o;
  }

  // ---------------- info ----------------
  static object Info() {
    var drives = new List<object>();
    foreach (var d in DriveInfo.GetDrives()) {
      try { if (d.DriveType == DriveType.Fixed && d.IsReady) drives.Add(Obj("name", d.Name.TrimEnd('\\'), "label", d.VolumeLabel, "total", d.TotalSize, "free", d.TotalFreeSpace)); } catch { }
    }
    string winOld = Path.Combine(Path.GetPathRoot(Environment.SystemDirectory), "Windows.old");
    return Obj("version", Version, "admin", isAdmin, "user", Environment.UserName, "machine", Environment.MachineName,
      "os", Environment.OSVersion.VersionString, "drives", drives, "windowsOld", Directory.Exists(winOld),
      "home", Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "site", Site);
  }

  // ---------------- categories ----------------
  static string Env(string v) { return Environment.ExpandEnvironmentVariables(v); }
  static List<string> L(params string[] p) { return p.Select(Env).ToList(); }
  static List<string> Glob(string parent, string pattern, params string[] subs) { // e.g. Chrome profiles
    var o = new List<string>(); parent = Env(parent);
    try { if (Directory.Exists(parent)) foreach (var d in Directory.GetDirectories(parent, pattern)) foreach (var s in subs) o.Add(Path.Combine(d, s)); } catch { }
    return o;
  }
  static List<Cat> cats;
  static List<Cat> Cats() {
    if (cats != null) return cats;
    string win = Env("%SystemRoot%"), local = Env("%LOCALAPPDATA%");
    cats = new List<Cat> {
      new Cat { Id = "usertemp", Name = "Temporary files (your account)", Icon = "🗂️", Desc = "Leftovers apps write to %TEMP% and forget. Only files older than 24 hours.", MinAgeHours = 24, Roots = () => L("%TEMP%") },
      new Cat { Id = "wintemp", Name = "Windows temporary files", Icon = "🪟", Desc = "C:\\Windows\\Temp — setup and service leftovers older than 24 hours.", Admin = true, MinAgeHours = 24, Roots = () => L(win + "\\Temp") },
      new Cat { Id = "wucache", Name = "Old Windows Update downloads", Icon = "🔄", Desc = "Update packages already installed. Windows downloads them again if ever needed.", Admin = true, MinAgeHours = 72, Roots = () => L(win + "\\SoftwareDistribution\\Download") },
      new Cat { Id = "delivery", Name = "Delivery Optimization cache", Icon = "📦", Desc = "Update pieces shared with other PCs. Safe to remove.", Admin = true, Roots = () => L(win + "\\ServiceProfiles\\NetworkService\\AppData\\Local\\Microsoft\\Windows\\DeliveryOptimization\\Cache") },
      new Cat { Id = "prefetch", Name = "Prefetch files", Icon = "⚡", Desc = "Launch-speed hints. Windows rebuilds them; apps may open a little slower the first time.", Admin = true, Checked = false, Pattern = "*.pf", Recurse = false, CleanDirs = false, Roots = () => L(win + "\\Prefetch") },
      new Cat { Id = "crash", Name = "Crash dumps & error reports", Icon = "💥", Desc = "Memory dumps and Windows Error Reporting files from old crashes.", Roots = () => L(local + "\\CrashDumps", local + "\\Microsoft\\Windows\\WER", "%ProgramData%\\Microsoft\\Windows\\WER", win + "\\Minidump", win + "\\LiveKernelReports") },
      new Cat { Id = "thumbs", Name = "Thumbnail cache", Icon = "🖼️", Desc = "Picture previews in File Explorer. Rebuilt automatically when you open folders.", Pattern = "thumbcache_*.db", Recurse = false, CleanDirs = false, Roots = () => L(local + "\\Microsoft\\Windows\\Explorer") },
      new Cat { Id = "browser", Name = "Browser caches", Icon = "🌐", Desc = "Cached web pages & images from Chrome, Edge, Brave and Firefox. Passwords, cookies and history are NOT touched. Close browsers first for the best result.", Roots = () => {
          var r = new List<string>();
          foreach (var b in new[] { "%LOCALAPPDATA%\\Google\\Chrome\\User Data", "%LOCALAPPDATA%\\Microsoft\\Edge\\User Data", "%LOCALAPPDATA%\\BraveSoftware\\Brave-Browser\\User Data" }) {
            r.AddRange(Glob(b, "Default", "Cache", "Code Cache", "GPUCache")); r.AddRange(Glob(b, "Profile *", "Cache", "Code Cache", "GPUCache"));
          }
          r.AddRange(Glob("%LOCALAPPDATA%\\Mozilla\\Firefox\\Profiles", "*", "cache2"));
          return r; } },
      new Cat { Id = "logs", Name = "Old log files", Icon = "📜", Desc = "Windows setup & update logs older than 7 days.", Admin = true, MinAgeHours = 168, Pattern = "*.log", Roots = () => L(win + "\\Logs\\CBS", win + "\\Logs\\DISM", win + "\\Panther") }
    };
    return cats;
  }

  // ---------------- jobs ----------------
  static string StartJob(string kind, Dictionary<string, object> args) {
    var j = new Job { Id = Guid.NewGuid().ToString("N"), Kind = kind };
    lock (Lk) jobs[j.Id] = j;
    var t = new Thread(() => {
      try {
        if (kind == "junk") j.Result = ScanJunk(j, StrList(args, "cats"));
        else if (kind == "large") j.Result = ScanLarge(j, Roots(args), (long)(Dbl(args, "minMB", 500) * 1048576), Str(args, "appdata") == "True");
        else if (kind == "dupes") j.Result = ScanDupes(j, Roots(args), (long)(Dbl(args, "minKB", 100) * 1024));
        else if (kind == "delete") j.Result = Delete(j, StrList(args, "ids"), Str(args, "recycleBin") == "True");
        else j.Error = "Unknown job";
      } catch (Exception ex) { j.Error = ex.Message; }
      j.Done = true;
    }) { IsBackground = true };
    if (kind == "delete") t.SetApartmentState(ApartmentState.STA);
    t.Start();
    return j.Id;
  }
  static double Dbl(Dictionary<string, object> d, string k, double def) { double v; return double.TryParse(Str(d, k), System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out v) ? v : def; }

  static Item Reg(string path, long size, DateTime mod, string mode) {
    var it = new Item { Path = path, Size = size, Modified = mod, Mode = mode };
    lock (Lk) { it.Id = (++nextId).ToString(); items[it.Id] = it; }
    return it;
  }
  static object Row(Item i) { return Obj("id", i.Id, "p", i.Path, "s", i.Size, "m", i.Modified.ToString("yyyy-MM-dd HH:mm")); }

  // walks a folder tree without following junctions / symlinks
  static IEnumerable<FileInfo> Walk(string root, string pattern, bool recurse, Func<string, bool> skipDir, Job j, Action onDenied) {
    var stack = new Stack<DirectoryInfo>();
    DirectoryInfo r0; try { r0 = new DirectoryInfo(root); if (!r0.Exists) yield break; } catch { yield break; }
    stack.Push(r0);
    while (stack.Count > 0) {
      if (j != null && j.Cancel) yield break;
      var d = stack.Pop(); FileInfo[] files = null; DirectoryInfo[] subs = null;
      try { files = d.GetFiles(pattern); } catch { if (onDenied != null) onDenied(); }
      if (files != null) foreach (var f in files) yield return f;
      if (!recurse) continue;
      try { subs = d.GetDirectories(); } catch { }
      if (subs != null) foreach (var s in subs) {
        try { if ((s.Attributes & FileAttributes.ReparsePoint) != 0) continue; } catch { continue; }
        if (skipDir != null && skipDir(s.FullName)) continue;
        stack.Push(s);
      }
    }
  }

  static object ScanJunk(Job j, List<string> want) {
    var res = new List<object>(); var now = DateTime.Now;
    foreach (var k in Cats()) {
      if (want.Count > 0 && !want.Contains(k.Id)) continue;
      if (j.Cancel) break;
      j.Phase = "Scanning " + k.Name + "…";
      var rows = new List<object>(); long total = 0; int denied = 0, young = 0;
      var roots = k.Roots().Where(Directory.Exists).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
      lock (Lk) catRoots[k.Id] = roots;
      foreach (var root in roots) {
        foreach (var f in Walk(root, k.Pattern, k.Recurse, null, j, () => denied++)) {
          long len; DateTime mod;
          try { len = f.Length; mod = f.LastWriteTime; } catch { continue; }
          if (k.MinAgeHours > 0 && (now - mod).TotalHours < k.MinAgeHours) { young++; continue; }
          var it = Reg(f.FullName, len, mod, "delete"); rows.Add(Row(it)); total += len;
          j.Count++; j.Bytes += len;
        }
      }
      res.Add(Obj("id", k.Id, "files", rows, "total", total, "denied", denied, "young", young, "found", roots.Count > 0, "needsAdmin", k.Admin && !isAdmin));
    }
    // Recycle Bin as one item
    var q = new SHQUERYRBINFO { cbSize = Marshal.SizeOf(typeof(SHQUERYRBINFO)) };
    long rbSize = 0, rbCount = 0; if (SHQueryRecycleBin(null, ref q) == 0) { rbSize = q.i64Size; rbCount = q.i64NumItems; }
    res.Add(Obj("id", "recyclebin", "size", rbSize, "count", rbCount));
    // Windows.old (handled by Windows Disk Cleanup)
    string winOld = Path.Combine(Path.GetPathRoot(Environment.SystemDirectory), "Windows.old");
    res.Add(Obj("id", "windowsold", "exists", Directory.Exists(winOld)));
    j.Phase = "Done";
    return res;
  }

  static List<string> Roots(Dictionary<string, object> args) {
    var r = StrList(args, "roots").Where(Directory.Exists).ToList();
    if (r.Count > 0) return r;
    var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
    return new[] { "Desktop", "Downloads", "Documents", "Pictures", "Videos", "Music" }.Select(s => Path.Combine(home, s)).Where(Directory.Exists).ToList();
  }
  static bool SystemDir(string p, bool allowAppData) {
    var n = Path.GetFileName(p).ToLowerInvariant();
    if (n == "$recycle.bin" || n == "system volume information" || n == "windows" || n == "program files" || n == "program files (x86)" || n == "programdata" || n == "$windows.~bt" || n == "$windows.~ws" || n == "windows.old" || n == "recovery" || n == "msocache") return true;
    if (!allowAppData && n == "appdata") return true;
    return false;
  }

  static object ScanLarge(Job j, List<string> roots, long min, bool appData) {
    var list = new List<Item>();
    foreach (var root in roots) {
      j.Phase = "Looking in " + root + "…";
      foreach (var f in Walk(root, "*", true, d => SystemDir(d, appData), j, null)) {
        j.Total++;
        long len; FileAttributes a;
        try { len = f.Length; a = f.Attributes; } catch { continue; }
        if (len < min || (a & FileAttributes.System) != 0) continue;
        list.Add(Reg(f.FullName, len, f.LastWriteTime, "recycle")); j.Count++; j.Bytes += len;
      }
    }
    return list.OrderByDescending(i => i.Size).Take(2000).Select(Row).ToList();
  }

  static object ScanDupes(Job j, List<string> roots, long min) {
    var bySize = new Dictionary<long, List<FileInfo>>();
    var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    foreach (var root in roots) {
      j.Phase = "Listing files in " + root + "…";
      foreach (var f in Walk(root, "*", true, d => SystemDir(d, false), j, null)) {
        long len; try { len = f.Length; if ((f.Attributes & FileAttributes.System) != 0) continue; } catch { continue; }
        if (len < min || !seen.Add(f.FullName)) continue;
        List<FileInfo> g; if (!bySize.TryGetValue(len, out g)) bySize[len] = g = new List<FileInfo>(); g.Add(f); j.Total++;
      }
    }
    var cands = bySize.Values.Where(g => g.Count > 1).ToList();
    long work = cands.Sum(g => (long)g.Count), done = 0;
    var groups = new List<object>(); long wasted = 0;
    foreach (var g in cands) {
      if (j.Cancel) break;
      j.Phase = "Comparing files… " + done + " / " + work;
      // quick hash of the first 64 KB, then full hash only for matches
      var quick = new Dictionary<string, List<FileInfo>>();
      foreach (var f in g) { done++; var h = Hash(f.FullName, 65536); if (h == null) continue; List<FileInfo> l; if (!quick.TryGetValue(h, out l)) quick[h] = l = new List<FileInfo>(); l.Add(f); }
      foreach (var qg in quick.Values.Where(x => x.Count > 1)) {
        var full = new Dictionary<string, List<FileInfo>>();
        foreach (var f in qg) { var h = f.Length <= 65536 ? "q" : Hash(f.FullName, long.MaxValue); if (h == null) continue; List<FileInfo> l; if (!full.TryGetValue(h, out l)) full[h] = l = new List<FileInfo>(); l.Add(f); }
        foreach (var fg in full.Values.Where(x => x.Count > 1)) {
          var rows = fg.OrderBy(f => f.LastWriteTime).Select(f => Row(Reg(f.FullName, f.Length, f.LastWriteTime, "recycle"))).ToList();
          groups.Add(Obj("size", fg[0].Length, "files", rows)); wasted += fg[0].Length * (fg.Count - 1);
          j.Count += fg.Count - 1; j.Bytes = wasted;
        }
      }
    }
    return groups.OrderByDescending(o => (long)((Dictionary<string, object>)o)["size"] * ((List<object>)((Dictionary<string, object>)o)["files"]).Count).Take(3000).ToList();
  }
  static string Hash(string path, long limit) {
    try {
      using (var s = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 1 << 16))
      using (var h = SHA256.Create()) {
        var buf = new byte[1 << 16]; long left = limit; int n;
        while (left > 0 && (n = s.Read(buf, 0, (int)Math.Min(buf.Length, left))) > 0) { h.TransformBlock(buf, 0, n, null, 0); left -= n; }
        h.TransformFinalBlock(buf, 0, 0); return Convert.ToBase64String(h.Hash);
      }
    } catch { return null; }
  }

  // ---------------- delete ----------------
  static object Delete(Job j, List<string> ids, bool emptyRecycleBin) {
    long freed = 0; int ok = 0, fail = 0; var errors = new List<object>();
    var list = new List<Item>();
    lock (Lk) foreach (var id in ids) { Item it; if (items.TryGetValue(id, out it)) list.Add(it); }
    j.Total = list.Count;
    var recycle = list.Where(i => i.Mode == "recycle").ToList();
    foreach (var it in list.Where(i => i.Mode == "delete")) {
      if (j.Cancel) break;
      j.Phase = "Removing " + Path.GetFileName(it.Path);
      try {
        if (File.Exists(it.Path)) { File.SetAttributes(it.Path, FileAttributes.Normal); File.Delete(it.Path); }
        ok++; freed += it.Size;
      } catch (Exception ex) { fail++; if (errors.Count < 300) errors.Add(Obj("p", it.Path, "why", ex is IOException ? "In use by another app" : ex is UnauthorizedAccessException ? "Access denied" : ex.Message)); }
      j.Count++; j.Bytes = freed;
    }
    for (int i = 0; i < recycle.Count && !j.Cancel; i += 100) {
      var batch = recycle.Skip(i).Take(100).Where(x => File.Exists(x.Path)).ToList();
      j.Phase = "Moving to Recycle Bin…";
      if (batch.Count > 0) ToRecycleBin(batch.Select(x => x.Path));
      foreach (var it in recycle.Skip(i).Take(100)) {
        if (File.Exists(it.Path)) { fail++; if (errors.Count < 300) errors.Add(Obj("p", it.Path, "why", "In use or protected")); }
        else { ok++; freed += it.Size; }
        j.Count++; j.Bytes = freed;
      }
    }
    // remove folders that THIS clean emptied (walking up, never past a junk location's root)
    j.Phase = "Tidying empty folders…";
    var cleanCats = Cats().Where(c => c.CleanDirs).Select(c => c.Id).ToList();
    List<string> roots; lock (Lk) roots = catRoots.Where(kv => cleanCats.Contains(kv.Key)).SelectMany(kv => kv.Value).Select(r => r.TrimEnd('\\') + "\\").ToList();
    foreach (var d in list.Where(i => i.Mode == "delete" && !File.Exists(i.Path)).Select(i => Path.GetDirectoryName(i.Path)).Distinct(StringComparer.OrdinalIgnoreCase).OrderByDescending(p => p.Length)) TidyUp(d, roots);
    if (emptyRecycleBin) {
      j.Phase = "Emptying Recycle Bin…";
      var q = new SHQUERYRBINFO { cbSize = Marshal.SizeOf(typeof(SHQUERYRBINFO)) }; long before = 0;
      if (SHQueryRecycleBin(null, ref q) == 0) before = q.i64Size;
      if (SHEmptyRecycleBin(IntPtr.Zero, null, 0x1 | 0x2 | 0x4) == 0) freed += before;
    }
    lock (Lk) foreach (var it in list) items.Remove(it.Id);
    j.Phase = "Done";
    return Obj("ok", ok, "failed", fail, "freed", freed, "errors", errors);
  }
  static void TidyUp(string dir, List<string> roots) {
    try {
      while (!string.IsNullOrEmpty(dir)) {
        var full = dir.TrimEnd('\\') + "\\";
        // must be strictly inside a junk root
        if (!roots.Any(r => full.StartsWith(r, StringComparison.OrdinalIgnoreCase) && full.Length > r.Length)) return;
        var di = new DirectoryInfo(dir);
        if (!di.Exists || (di.Attributes & FileAttributes.ReparsePoint) != 0 || di.EnumerateFileSystemInfos().Any()) return;
        di.Delete(); dir = Path.GetDirectoryName(dir);
      }
    } catch { }
  }

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct SHFILEOPSTRUCT { public IntPtr hwnd; public uint wFunc; public string pFrom; public string pTo; public ushort fFlags; public bool fAnyOperationsAborted; public IntPtr hNameMappings; public string lpszProgressTitle; }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHFileOperation(ref SHFILEOPSTRUCT op);
  static void ToRecycleBin(IEnumerable<string> paths) {
    // FO_DELETE with ALLOWUNDO (Recycle Bin), NOCONFIRMATION, SILENT, NOERRORUI
    var op = new SHFILEOPSTRUCT { wFunc = 3, pFrom = string.Join("\0", paths) + "\0\0", fFlags = (ushort)(0x40 | 0x10 | 0x4 | 0x400) };
    SHFileOperation(ref op);
  }
  [StructLayout(LayoutKind.Sequential, Pack = 1)] struct SHQUERYRBINFO { public int cbSize; public long i64Size; public long i64NumItems; }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHQueryRecycleBin(string root, ref SHQUERYRBINFO info);
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHEmptyRecycleBin(IntPtr hwnd, string root, uint flags);

  [DllImport("dnsapi.dll")] static extern bool DnsFlushResolverCache();

  // ---------------- actions ----------------
  static object Action(string name, Dictionary<string, object> a) {
    switch (name) {
      case "flushdns": {
        // Same as "ipconfig /flushdns", but works without administrator rights on current Windows builds.
        bool ok = false; try { ok = DnsFlushResolverCache(); } catch { }
        if (ok) return Obj("ok", true, "output", "Windows IP Configuration\n\nSuccessfully flushed the DNS Resolver Cache.");
        var psi = new ProcessStartInfo("ipconfig", "/flushdns") { UseShellExecute = false, RedirectStandardOutput = true, CreateNoWindow = true, StandardOutputEncoding = Encoding.Default };
        using (var p = Process.Start(psi)) { var o = p.StandardOutput.ReadToEnd(); p.WaitForExit(10000); return Obj("ok", p.ExitCode == 0, "output", o.Trim()); }
      }
      case "diskcleanup": Process.Start("cleanmgr.exe"); return Obj("ok", true);
      case "storagesense": Process.Start("ms-settings:storagesense"); return Obj("ok", true);
      case "reveal": {
        Item it; lock (Lk) items.TryGetValue(Str(a, "id"), out it);
        if (it == null) return Obj("ok", false);
        Process.Start("explorer.exe", "/select,\"" + it.Path + "\""); return Obj("ok", true);
      }
      case "openurl": {
        var u = Str(a, "url");
        if (!u.StartsWith(Site) && !u.StartsWith("https://github.com/OPTAXER/opr-x-tools")) return Obj("ok", false, "error", "Only OPR X Tools links can be opened.");
        Process.Start(u); return Obj("ok", true);
      }
      case "admin": {
        try { Process.Start(new ProcessStartInfo(Application.ExecutablePath) { Verb = "runas", UseShellExecute = true }); }
        catch { return Obj("ok", false, "error", "Administrator permission was not given."); }
        try { mutex.ReleaseMutex(); } catch { }
        new Thread(() => { Thread.Sleep(800); Environment.Exit(0); }).Start();
        return Obj("ok", true);
      }
      case "pickfolder": {
        string picked = null;
        var t = new Thread(() => {
          using (var owner = new Form { TopMost = true, ShowInTaskbar = false, Width = 0, Height = 0, FormBorderStyle = FormBorderStyle.None, StartPosition = FormStartPosition.CenterScreen })
          using (var dlg = new FolderBrowserDialog { Description = "Choose a folder for OPR X PC Cleaner to scan", ShowNewFolderButton = false }) {
            owner.Show(); owner.Activate();
            if (dlg.ShowDialog(owner) == DialogResult.OK) picked = dlg.SelectedPath;
          }
        });
        t.SetApartmentState(ApartmentState.STA); t.Start(); t.Join();
        return Obj("ok", picked != null, "path", picked);
      }
      case "quit": new Thread(() => { Thread.Sleep(300); Environment.Exit(0); }).Start(); return Obj("ok", true);
    }
    return Obj("ok", false, "error", "Unknown action");
  }

  // ---------------- updates ----------------
  static object CheckUpdate() {
    try {
      using (var w = new WebClient()) {
        w.Headers["User-Agent"] = "OPRX-PC-Cleaner/" + Version; w.Encoding = Encoding.UTF8;
        var d = J.Deserialize<Dictionary<string, object>>(w.DownloadString(UpdateUrl + "?r=" + DateTime.UtcNow.Ticks));
        var latest = Str(d, "version");
        Version a, b; bool newer = System.Version.TryParse(latest, out a) && System.Version.TryParse(Version, out b) && a > b;
        return Obj("ok", true, "current", Version, "latest", latest, "available", newer, "date", Str(d, "date"), "notes", d.ContainsKey("notes") ? d["notes"] : null, "page", Site + "tools/pc-cleaner/");
      }
    } catch (Exception ex) { return Obj("ok", false, "current", Version, "error", ex.Message); }
  }
}
