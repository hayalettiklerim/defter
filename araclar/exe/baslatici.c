/* Yaprak Flipbook başlatıcısı (Windows).
   Bu .exe'nin sonuna eklenmiş defter dosyalarını %LOCALAPPDATA%\YaprakFlipbook altına çıkarır
   ve index.html'i varsayılan tarayıcıda açar. Kurulum gerekmez.
   Ek biçimi: [ad uzunluğu u32][ad UTF-8][veri uzunluğu u32][veri] ... + son 16 bayt: "YAPRAKFB" u32 ek_uzunluğu u32 dosya_sayısı */
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <shellapi.h>
#include <shlobj.h>
#include <stdint.h>

static void hata(const wchar_t *m) { MessageBoxW(NULL, m, L"Yaprak Flipbook", MB_ICONERROR | MB_OK); }

static int oku(HANDLE f, void *buf, DWORD n) {
  DWORD got = 0, total = 0;
  while (total < n) { if (!ReadFile(f, (char *)buf + total, n - total, &got, NULL) || got == 0) return 0; total += got; }
  return 1;
}

static void klasorleri_olustur(wchar_t *yol) {
  for (wchar_t *p = yol + 3; *p; p++) if (*p == L'\\') { *p = 0; CreateDirectoryW(yol, NULL); *p = L'\\'; }
}

int WINAPI wWinMain(HINSTANCE h, HINSTANCE p, PWSTR cmd, int show) {
  wchar_t exe[MAX_PATH];
  GetModuleFileNameW(NULL, exe, MAX_PATH);
  HANDLE f = CreateFileW(exe, GENERIC_READ, FILE_SHARE_READ, NULL, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL);
  if (f == INVALID_HANDLE_VALUE) { hata(L"Program kendi dosyasını okuyamadı."); return 1; }
  LARGE_INTEGER boyut; GetFileSizeEx(f, &boyut);
  char son[16];
  LARGE_INTEGER konum; konum.QuadPart = boyut.QuadPart - 16;
  SetFilePointerEx(f, konum, NULL, FILE_BEGIN);
  if (!oku(f, son, 16) || memcmp(son, "YAPRAKFB", 8) != 0) { hata(L"Bu programın içinde defter bulunamadı."); CloseHandle(f); return 1; }
  uint32_t ekUz = *(uint32_t *)(son + 8), sayi = *(uint32_t *)(son + 12);

  /* hedef klasör: %LOCALAPPDATA%\YaprakFlipbook\<exe adı>-<boyut> */
  wchar_t hedef[MAX_PATH * 2], ad[MAX_PATH];
  if (!GetEnvironmentVariableW(L"LOCALAPPDATA", hedef, MAX_PATH)) GetTempPathW(MAX_PATH, hedef);
  const wchar_t *taban = wcsrchr(exe, L'\\'); taban = taban ? taban + 1 : exe;
  lstrcpynW(ad, taban, MAX_PATH);
  wchar_t *nokta = wcsrchr(ad, L'.'); if (nokta) *nokta = 0;
  for (wchar_t *c = ad; *c; c++) if (*c == L' ') *c = L'_';
  wsprintfW(hedef + lstrlenW(hedef), L"\\YaprakFlipbook\\%s-%lx\\", ad, (unsigned long)boyut.QuadPart);
  klasorleri_olustur(hedef);

  konum.QuadPart = boyut.QuadPart - 16 - ekUz;
  SetFilePointerEx(f, konum, NULL, FILE_BEGIN);
  for (uint32_t i = 0; i < sayi; i++) {
    uint32_t adUz, veriUz;
    char adU8[1024];
    if (!oku(f, &adUz, 4) || adUz >= sizeof(adU8) || !oku(f, adU8, adUz) || !oku(f, &veriUz, 4)) { hata(L"Defter dosyası bozuk."); CloseHandle(f); return 1; }
    adU8[adUz] = 0;
    wchar_t adW[1024], yol[MAX_PATH * 3];
    MultiByteToWideChar(CP_UTF8, 0, adU8, -1, adW, 1024);
    for (wchar_t *c = adW; *c; c++) if (*c == L'/') *c = L'\\';
    if (wcsstr(adW, L"..")) { hata(L"Geçersiz dosya adı."); CloseHandle(f); return 1; }
    lstrcpyW(yol, hedef); lstrcatW(yol, adW);
    klasorleri_olustur(yol);
    /* aynı boyutta dosya zaten varsa (ikinci açılış) yeniden yazma */
    WIN32_FILE_ATTRIBUTE_DATA bilgi;
    if (GetFileAttributesExW(yol, GetFileExInfoStandard, &bilgi) && bilgi.nFileSizeHigh == 0 && bilgi.nFileSizeLow == veriUz) {
      LARGE_INTEGER atla; atla.QuadPart = veriUz; SetFilePointerEx(f, atla, NULL, FILE_CURRENT); continue;
    }
    HANDLE o = CreateFileW(yol, GENERIC_WRITE, 0, NULL, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
    if (o == INVALID_HANDLE_VALUE) { hata(L"Dosyalar yazılamadı."); CloseHandle(f); return 1; }
    static char tampon[1 << 16];
    uint32_t kalan = veriUz;
    while (kalan) {
      DWORD n = kalan > sizeof(tampon) ? sizeof(tampon) : kalan, yazilan;
      if (!oku(f, tampon, n) || !WriteFile(o, tampon, n, &yazilan, NULL)) { hata(L"Dosyalar yazılamadı."); CloseHandle(o); CloseHandle(f); return 1; }
      kalan -= n;
    }
    CloseHandle(o);
  }
  CloseHandle(f);
  wchar_t index[MAX_PATH * 3];
  lstrcpyW(index, hedef); lstrcatW(index, L"index.html");
  if ((INT_PTR)ShellExecuteW(NULL, L"open", index, NULL, hedef, SW_SHOWNORMAL) <= 32) hata(L"Tarayıcı açılamadı. Bilgisayarda bir web tarayıcısı (Edge, Chrome) olmalı.");
  return 0;
}
