param([string]$PdfPath, [string]$OutPath)
$code = @'
using System;
using System.IO;
using System.IO.Compression;
using System.Text;
using System.Text.RegularExpressions;
using System.Collections.Generic;

public class PdfText {
  static Encoding L1 = Encoding.GetEncoding(28591);
  byte[] data; string s;
  Dictionary<int,string> dicts = new Dictionary<int,string>();
  Dictionary<int,byte[]> streams = new Dictionary<int,byte[]>();
  Dictionary<int,Font> fontCache = new Dictionary<int,Font>();

  class Font { public bool TwoByte; public Dictionary<int,string> Map = new Dictionary<int,string>(); }

  public PdfText(string path) {
    data = File.ReadAllBytes(path); s = L1.GetString(data);
    foreach (Match m in Regex.Matches(s, @"(\d+)\s+(\d+)\s+obj\b")) {
      int id = int.Parse(m.Groups[1].Value);
      int start = m.Index + m.Length;
      int end = s.IndexOf("endobj", start); if (end < 0) end = s.Length;
      string body = s.Substring(start, end - start);
      int si = body.IndexOf("stream");
      if (si >= 0 && body.Substring(0, si).Contains("<<")) {
        string dict = body.Substring(0, si);
        int ds = si + 6; if (body[ds] == '\r') ds++; if (body[ds] == '\n') ds++;
        int es = body.LastIndexOf("endstream"); if (es < 0) es = body.Length;
        byte[] raw = L1.GetBytes(body.Substring(ds, es - ds));
        dicts[id] = dict;
        if (dict.Contains("FlateDecode")) { try { raw = Inflate(raw); } catch { } }
        streams[id] = raw;
      } else dicts[id] = body;
    }
  }
  static byte[] Inflate(byte[] raw) {
    using (var ms = new MemoryStream(raw, 2, raw.Length - 2))
    using (var ds = new DeflateStream(ms, CompressionMode.Decompress))
    using (var o = new MemoryStream()) {
      var buf = new byte[8192]; int n;
      try { while ((n = ds.Read(buf, 0, buf.Length)) > 0) o.Write(buf, 0, n); } catch { }
      return o.ToArray();
    }
  }
  string D(int id) { string v; return dicts.TryGetValue(id, out v) ? v : ""; }
  static int Ref(string dict, string key) {
    var m = Regex.Match(dict, "/" + key + @"\s+(\d+)\s+\d+\s+R"); return m.Success ? int.Parse(m.Groups[1].Value) : -1;
  }
  static string SubDict(string d, string key) {
    int i = d.IndexOf("/" + key); if (i < 0) return null;
    int j = i + key.Length + 1; while (j < d.Length && char.IsWhiteSpace(d[j])) j++;
    if (j + 1 < d.Length && d[j] == '<' && d[j+1] == '<') {
      int depth = 0; int k = j;
      for (; k < d.Length - 1; k++) {
        if (d[k] == '<' && d[k+1] == '<') { depth++; k++; }
        else if (d[k] == '>' && d[k+1] == '>') { depth--; k++; if (depth == 0) break; }
      }
      return d.Substring(j, k - j + 1);
    }
    return null;
  }
  string Resolve(string d, string key) {
    string sd = SubDict(d, key); if (sd != null) return sd;
    int r = Ref(d, key); return r >= 0 ? D(r) : null;
  }
  Font GetFont(int id) {
    Font f; if (fontCache.TryGetValue(id, out f)) return f;
    f = new Font(); string fd = D(id);
    f.TwoByte = fd.Contains("/Type0");
    int tu = Ref(fd, "ToUnicode");
    if (tu >= 0 && streams.ContainsKey(tu)) ParseCMap(L1.GetString(streams[tu]), f);
    fontCache[id] = f; return f;
  }
  static string Hex2Str(string h) {
    var sb = new StringBuilder();
    for (int i = 0; i + 4 <= h.Length; i += 4) sb.Append((char)Convert.ToInt32(h.Substring(i, 4), 16));
    if (h.Length == 2) sb.Append((char)Convert.ToInt32(h, 16));
    return sb.ToString();
  }
  static void ParseCMap(string c, Font f) {
    foreach (Match blk in Regex.Matches(c, @"beginbfchar(.*?)endbfchar", RegexOptions.Singleline))
      foreach (Match m in Regex.Matches(blk.Groups[1].Value, @"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]*)>"))
        f.Map[Convert.ToInt32(m.Groups[1].Value, 16)] = Hex2Str(m.Groups[2].Value);
    foreach (Match blk in Regex.Matches(c, @"beginbfrange(.*?)endbfrange", RegexOptions.Singleline)) {
      foreach (Match m in Regex.Matches(blk.Groups[1].Value, @"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(<([0-9A-Fa-f]+)>|\[([^\]]*)\])")) {
        int a = Convert.ToInt32(m.Groups[1].Value, 16), b = Convert.ToInt32(m.Groups[2].Value, 16);
        if (m.Groups[4].Success) {
          string h = m.Groups[4].Value; int baseV = Convert.ToInt32(h.Substring(h.Length - 4 < 0 ? 0 : h.Length - 4), 16);
          string prefix = h.Length > 4 ? Hex2Str(h.Substring(0, h.Length - 4)) : "";
          for (int k = a; k <= b; k++) f.Map[k] = prefix + (char)(baseV + k - a);
        } else {
          var items = Regex.Matches(m.Groups[5].Value, @"<([0-9A-Fa-f]*)>"); int k = a;
          foreach (Match it in items) f.Map[k++] = Hex2Str(it.Groups[1].Value);
        }
      }
    }
  }
  string Decode(byte[] b, Font f) {
    var sb = new StringBuilder();
    if (f == null) { foreach (var x in b) sb.Append((char)x); return sb.ToString(); }
    if (f.TwoByte) {
      for (int i = 0; i + 1 < b.Length; i += 2) { int c = (b[i] << 8) | b[i+1]; string v; sb.Append(f.Map.TryGetValue(c, out v) && v != "\0" && v.Length > 0 ? v : "{g" + c + "}"); }
    } else {
      foreach (var x in b) { string v; sb.Append(f.Map.TryGetValue(x, out v) && v != "\0" && v.Length > 0 ? v : (x < 32 ? "{b" + x + "}" : ((char)x).ToString())); }
    }
    return sb.ToString();
  }

  public string Run() {
    var sb = new StringBuilder();
    int root = Ref(s.Substring(s.LastIndexOf("trailer") >= 0 ? s.LastIndexOf("trailer") : 0), "Root");
    var pages = new List<int>();
    if (root >= 0) Walk(Ref(D(root), "Pages"), pages, null);
    var pageRes = new Dictionary<int,string>();
    if (pages.Count == 0) {
      foreach (var kv in dicts) if (Regex.IsMatch(kv.Value, @"/Type\s*/Page[^s]")) pages.Add(kv.Key);
    }
    int pn = 0;
    foreach (int p in pages) {
      pn++;
      sb.Append("\n===== PAGE " + pn + " =====\n");
      string pd = D(p);
      string res = Resolve(pd, "Resources") ?? inheritedRes.GetValueOrDefault2(p);
      var content = new List<int>();
      var cm = Regex.Match(pd, @"/Contents\s*\[([^\]]*)\]");
      if (cm.Success) foreach (Match r in Regex.Matches(cm.Groups[1].Value, @"(\d+)\s+\d+\s+R")) content.Add(int.Parse(r.Groups[1].Value));
      else { int c = Ref(pd, "Contents"); if (c >= 0) content.Add(c); }
      var all = new MemoryStream();
      foreach (int c in content) if (streams.ContainsKey(c)) { all.Write(streams[c], 0, streams[c].Length); all.WriteByte(10); }
      Interp(all.ToArray(), res, sb, 0);
    }
    return sb.ToString();
  }
  Dictionary<int,string> inheritedRes = new Dictionary<int,string>();
  void Walk(int node, List<int> pages, string res) {
    if (node < 0) return; string d = D(node);
    string r = Resolve(d, "Resources") ?? res;
    if (Regex.IsMatch(d, @"/Type\s*/Pages")) {
      var km = Regex.Match(d, @"/Kids\s*\[([^\]]*)\]");
      if (km.Success) foreach (Match m in Regex.Matches(km.Groups[1].Value, @"(\d+)\s+\d+\s+R")) Walk(int.Parse(m.Groups[1].Value), pages, r);
    } else { pages.Add(node); if (r != null) inheritedRes[node] = r; }
  }
  Dictionary<string,Font> FontsOf(string res) {
    var map = new Dictionary<string,Font>(); if (res == null) return map;
    string fd = Resolve(res, "Font"); if (fd == null) return map;
    foreach (Match m in Regex.Matches(fd, @"/([^\s/<>\[\]]+)\s+(\d+)\s+\d+\s+R")) map[m.Groups[1].Value] = GetFont(int.Parse(m.Groups[2].Value));
    return map;
  }
  void Interp(byte[] c, string res, StringBuilder sb, int depth) {
    var fonts = FontsOf(res); Font cur = null;
    var ops = new List<object>(); int i = 0; int n = c.Length;
    double lastY = double.NaN;
    while (i < n) {
      byte ch = c[i];
      if (ch == ' ' || ch == '\n' || ch == '\r' || ch == '\t' || ch == 0 || ch == 12) { i++; continue; }
      if (ch == '%') { while (i < n && c[i] != '\n' && c[i] != '\r') i++; continue; }
      if (ch == '(') { var b = new MemoryStream(); int lvl = 1; i++;
        while (i < n && lvl > 0) { byte x = c[i];
          if (x == '\\' && i + 1 < n) { i++; byte e = c[i];
            if (e == 'n') b.WriteByte(10); else if (e == 'r') b.WriteByte(13); else if (e == 't') b.WriteByte(9);
            else if (e == 'b') b.WriteByte(8); else if (e == 'f') b.WriteByte(12);
            else if (e >= '0' && e <= '7') { int v = 0, k = 0; while (k < 3 && i < n && c[i] >= '0' && c[i] <= '7') { v = v * 8 + (c[i] - '0'); i++; k++; } i--; b.WriteByte((byte)v); }
            else if (e == '\r' || e == '\n') { } else b.WriteByte(e);
            i++; continue; }
          if (x == '(') lvl++; else if (x == ')') { lvl--; if (lvl == 0) { i++; break; } }
          b.WriteByte(x); i++; }
        ops.Add(b.ToArray()); continue; }
      if (ch == '<' && i + 1 < n && c[i+1] == '<') { int lvl = 0; while (i < n - 1) { if (c[i]=='<'&&c[i+1]=='<'){lvl++;i+=2;} else if (c[i]=='>'&&c[i+1]=='>'){lvl--;i+=2; if(lvl==0)break;} else i++; } continue; }
      if (ch == '<') { var hs = new StringBuilder(); i++; while (i < n && c[i] != '>') { if (Uri.IsHexDigit((char)c[i])) hs.Append((char)c[i]); i++; } i++;
        string h = hs.ToString(); if (h.Length % 2 == 1) h += "0"; var bb = new byte[h.Length / 2];
        for (int k = 0; k < bb.Length; k++) bb[k] = Convert.ToByte(h.Substring(k * 2, 2), 16); ops.Add(bb); continue; }
      if (ch == '[') { ops.Add("["); i++; continue; }
      if (ch == ']') { ops.Add("]"); i++; continue; }
      if (ch == '/') { int st = i; i++; while (i < n && !IsDelim(c[i])) i++; ops.Add(L1.GetString(c, st, i - st)); continue; }
      int s0 = i; while (i < n && !IsDelim(c[i])) i++; if (i == s0) { i++; continue; }
      string tok = L1.GetString(c, s0, i - s0);
      double num; if (double.TryParse(tok, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out num)) { ops.Add(num); continue; }
      // operator
      switch (tok) {
        case "BI": { int e = IndexOf(c, "EI", i); i = e < 0 ? n : e + 2; break; }
        case "Tf": if (ops.Count >= 2 && ops[ops.Count-2] is string) { Font f; string nm = ((string)ops[ops.Count-2]).TrimStart('/'); cur = fonts.TryGetValue(nm, out f) ? f : null; } break;
        case "Tj": case "'": case "\"":
          if (tok != "Tj") sb.Append('\n');
          if (ops.Count > 0 && ops[ops.Count-1] is byte[]) sb.Append(Decode((byte[])ops[ops.Count-1], cur)); break;
        case "TJ": { int st = ops.LastIndexOf("["); if (st >= 0) for (int k = st + 1; k < ops.Count; k++) {
            if (ops[k] is byte[]) sb.Append(Decode((byte[])ops[k], cur));
            else if (ops[k] is double && (double)ops[k] < -180) sb.Append(' '); } break; }
        case "Td": case "TD": if (ops.Count >= 2 && ops[ops.Count-1] is double) { double ty = (double)ops[ops.Count-1]; if (Math.Abs(ty) > 0.5) sb.Append('\n');  } break;
        case "T*": sb.Append('\n'); break;
        case "Tm": if (ops.Count >= 6 && ops[ops.Count-1] is double) { double y = (double)ops[ops.Count-1]; if (double.IsNaN(lastY) || Math.Abs(y - lastY) > 1) sb.Append('\n'); lastY = y; } break;
        case "ET": break;
        case "Do": if (depth < 5 && ops.Count > 0 && ops[ops.Count-1] is string && res != null) {
            string xd = Resolve(res, "XObject"); if (xd != null) { int r = Ref(xd, ((string)ops[ops.Count-1]).TrimStart('/'));
              if (r >= 0 && streams.ContainsKey(r) && D(r).Contains("/Form")) { string xr = Resolve(D(r), "Resources") ?? res; Interp(streams[r], xr, sb, depth + 1); } } } break;
      }
      ops.Clear();
    }
  }
  static bool IsDelim(byte b) { return b == ' ' || b == '\n' || b == '\r' || b == '\t' || b == 0 || b == 12 || b == '(' || b == ')' || b == '<' || b == '>' || b == '[' || b == ']' || b == '/' || b == '%' || b == '{' || b == '}'; }
  static int IndexOf(byte[] c, string pat, int from) { for (int i = from; i < c.Length - pat.Length; i++) { bool ok = true; for (int k = 0; k < pat.Length; k++) if (c[i+k] != pat[k]) { ok = false; break; } if (ok && (i + 2 >= c.Length || IsDelim(c[i+2]))) return i; } return -1; }
}
public static class DictExt { public static string GetValueOrDefault2(this Dictionary<int,string> d, int k) { string v; return d.TryGetValue(k, out v) ? v : null; } }
'@
Add-Type -TypeDefinition $code -Language CSharp
$t = (New-Object PdfText $PdfPath).Run()
$t = [regex]::Replace($t, "[\x00-\x08\x0B\x0C\x0E-\x1F]", { param($m) "{" + [int][char]$m.Value + "}" }); [IO.File]::WriteAllText($OutPath, $t, (New-Object Text.UTF8Encoding $false))
"chars=$($t.Length)"
