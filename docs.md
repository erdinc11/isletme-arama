# İşletme Arama — Proje Dokümanı

Türkiye genelinde işletme arama, bölge bazlı personel yetkilendirme ve satış takip paneli.

- **Canlı site:** https://isletme-arama.erdibaba3.workers.dev/
- **Kod deposu:** https://github.com/erdinc11/isletme-arama (dal: `main`)
- **Barındırma:** Cloudflare Workers + D1 (GitHub Pages kapatıldı, kullanılmıyor)

---

## 1. Genel Bakış

Site, sektör/işletme adıyla Türkiye'de işletme arar; sonuçları bölge, il ve ilçeye göre filtreler ve gruplar. Adres, telefon, web sitesi, puan ve çalışma saatleri Google kaydında varsa gösterilir.

Üzerinde bir **satış takip sistemi** vardır:

- Her personele kendi kullanıcı adı ve şifresi verilir.
- Her personele **il ve/veya ilçe** bazında bölge atanır.
- Personel sadece atandığı il/ilçede arama yapabilir ve kayıt tutabilir.
- Ana yönetici tüm personeli, bölgeleri, notları ve toplantıları tek panelden yönetir.
- Bölge başka personele devredilince eski notlar ve satış geçmişi yeni personele görünür; iş kaldığı yerden devam eder.

Amaç: Türkiye genelinde bölgesel satış ağı kurmak, tüm çalışanları tek panelden yönetmek ve hiçbir müşteri/satış fırsatının takipsiz kalmamasını sağlamak.

---

## 2. Kullanıcılar, Roller ve Giriş

### 2.1 Roller

| Rol | `role` değeri | Ne yapabilir? |
|---|---|---|
| Ana yönetici | `admin` | Her şeyi görür ve yönetir: kullanıcı ekleme, şifre sıfırlama, aktif/pasif yapma, bölge atama/değiştirme, tüm illerde arama, tüm not/toplantı/durumları görme |
| Personel | `staff` | Sadece kendisine atanan il/ilçelerde arama yapar, not/toplantı/durum kaydı tutar. Yönetim panelini göremez |

### 2.2 Giriş sistemi

- Giriş ekranı: kullanıcı adı + şifre (göz simgesiyle şifre gösterme/gizleme).
- Yanlış bilgi: `Kullanıcı adı veya şifre hatalı.`
- Pasif hesap: `Hesabınız yönetici tarafından kapatılmıştır. Yöneticinize başvurun.`
- Başarılı giriş sonrası oturum çerezi (`session`, HttpOnly, 7 gün) saklanır. Tarayıcı kapatılsa da oturum sürer.
- Yönetici giriş yapınca doğrudan **Yönetim Paneli** açılır. Personel **İşletme ara** sayfasına gider.
- Çıkış: sol menünün altındaki **Çıkış Yap**.
- Şifreler **PBKDF2-HMAC-SHA256** (100.000 tur, 16 bayt tuz) ile şifreli saklanır. Yönetici bile gerçek şifreyi göremez; sadece yeni şifre vererek sıfırlayabilir (`lib/server-auth.ts`).
- Hesap pasife alındığında mevcut oturumları da silinir; personel anında çıkış yapmış olur.
- Yönetici kendi hesabını pasife alamaz.

### 2.3 İlk yönetici hesabı

İlk `admin` kullanıcısı veritabanına elle eklenir (seed). Şifre hash'i Node ile üretilir:

```sh
node -e "const c=require('crypto');const pw='BURAYA_SIFRE';const salt=c.randomBytes(16).toString('hex');const h=c.pbkdf2Sync(pw,Buffer.from(salt,'hex'),100000,32,'sha256').toString('hex');console.log('pbkdf2$100000$'+salt+'$'+h)"
```

Çıkan değer `users.password_hash` alanına yazılır:

```sql
INSERT INTO users (id, username, password_hash, display_name, role, active, created_at)
VALUES ('<uuid>', 'admin', '<hash>', 'Ana Yönetici', 'admin', 1, '<ISO tarih>');
```

> Güvenlik: Gerçek şifreler ve API anahtarları bu dosyaya **yazılmaz**. Anahtarlar yalnızca Cloudflare secret olarak saklanır.

---

## 3. Bölge Yetkilendirme Kuralları

Atamalar `territories` tablosunda satır satır tutulur: `(user_id, province, district)`.

- `district = ''` ise atama **ilin tamamı** demektir.
- `district` dolu ise atama **sadece o ilçe** demektir. Bir personele birden çok satır atanabilir.

### 3.1 Aramada yetki (sunucuda zorunlu kontrol)

Personel için istenen kapsam atanan bölgeye **tam uymak zorundadır**:

| Personelin ataması | İzinli arama | İzinli değil |
|---|---|---|
| İstanbul (tümü) | İl = İstanbul, ilçe herhangi biri veya boş | Başka il |
| İstanbul / Kadıköy | İl = İstanbul **ve** İlçe = Kadıköy | İstanbul geneli (ilçesiz), başka ilçe, başka il |
| Birden çok atama | Atamalardan herhangi birine uyan kapsam | Hiçbirine uymayan kapsam, bölge/ilçesiz genel arama |

- Sunucu (API) kontrolü bypass edilemez: adres/istekle başka şehir denenirse
  `403` ve mesaj döner: **"Bu il için yetkiniz yok. Sadece atandığınız il ve ilçelerde arama yapabilirsiniz."**
- Arayüz ayrıca yetkisiz seçenekleri hiç göstermez: personele Bölge seçimi gizlidir, İl listesinde sadece atandığı iller, İlçe listesinde sadece atandığı ilçeler çıkar. Haritada başka ile tıklanırsa "Bu bölge size atanmamış" uyarısı çıkar.
- Bölge atanmamış personel arama yapamaz; ekranda "Size henüz bölge atanmadı" uyarısı görünür.
- Yönetici (`admin`) kısıtsız arar.

### 3.2 Not / toplantı / durum kayıtlarında yetki

- Kayıt eklerken işletmenin ili/ilçesi gönderilir; personel için atama dışı il/ilçeye kayıt `403` ile reddedilir: **"Bu il/ilçe için yetkiniz yok."**
- Kayıtlar **işletmeye** (place_id) ve **il/ilçeye** bağlıdır, kişiye değil.
- Görünürlük bölgeye göredir: personel, atandığı il/ilçedeki **tüm** notları/toplantıları görür (kendinden önce o bölgede çalışanların kayıtları dahil). Her kayıtta yazanın kullanıcı adı görünür ("`buraktosun` yazdı").
- Silme/düzenleme: personel sadece **kendi** kaydını silebilir/düzenleyebilir. Yönetici hepsini silebilir.
- Bölge devri: yönetici bölgeyi yeni personele atar; eski notlar ve durumlar yeni personele aynen görünür, süreç kaldığı yerden sürer. Eski personel bölgeyi kaybedince o kayıtlar ona artık görünmez.

Durumlar: her işletme için kullanıcı başına `rejected` (Reddetti) veya `callback` (Tekrar Aranacak) ya da durum yok.

---

## 4. Özellikler

### 4.1 İşletme arama

- Kelime (sektör/işletme adı) + Bölge / İl / İlçe filtreleri; hızlı arama kısayolları (Kafeler, Restoranlar, Diş klinikleri, Oteller, Araç kiralama, Oto servisleri, Mobilyacılar).
- Sonuçlar gruplandırılabilir: gruplama yok / bölgeye göre / ile göre / ilçeye göre.
- Sonuç kartı/tablosu: işletme adı, kategori, konum, adres, telefon, web sitesi, puan, yorum sayısı.
- Detay penceresi: adres, konum, telefon, web sitesi, puan, çalışma saatleri, "şu anda açık/kapalı", kalıcı/geçici kapalı durumu, Google Haritalar linki.
- Sayfalama: "Daha fazla sonuç" (Google en fazla 60 sonuç verir; sayfa başına 20).

### 4.2 İki çalışma modu

| Mod | Açıklama |
|---|---|
| Canlı (`live`) | `GOOGLE_PLACES_API_KEY` secret tanımlıysa Google Places API ile tablo araması yapılır |
| Harita (`map`) | Anahtar yoksa `/api/isletmeler` canlı olmadığını bildirir; site Google Haritalar gömülü görünümüne düşer |

### 4.3 Takip (personel tarafı)

- **Not ekle:** işletme başına serbest metin (en fazla 4000 karakter). Tarih/saat otomatik.
- **Toplantı ayarla:** tarih + saat seçimi, düzenleme ve iptal edilebilir.
- **Durum:** Reddetti / Tekrar Aranacak işaretleme veya kaldırma.
- **Notlarım:** Bölgedeki tüm notlar (kim yazdı etiketiyle), kronolojik.
- **Toplantılar:** Bölgedeki toplantılar; geçmişe göre ayrıştırılmış sıralama (yaklaşanlar önce).

### 4.4 Yönetim Paneli (yalnızca `admin`)

Girişte doğrudan açılır. Birbiriyle ilgili işler aynı sekmede, ilgisiz işler ayrı sekmelerde durur. Sekme durumu adreste tutulur (`?tab=ekip&sub=performans`).

| Ana sekme | Alt sekmeler | İçerik |
|---|---|---|
| Genel bakış | — | Bölgesiz personel uyarısı, 4 KPI kartı (aktif kullanıcı, bu hafta not, yaklaşan toplantı, tekrar aranacak — tıklanınca ilgili sekmeye gider), En aktif 5 personel, En yakın 5 toplantı, Son notlar |
| Ekip | Personeller · Performans | Personeller: aranabilir/filtrelenebilir liste (kişi, bölgeler, durum, son giriş), **Yeni personel** düğmesi. Performans: il filtreli aktiflik sıralaması |
| Saha kayıtları | Notlar · Toplantılar · Satış durumları | Ortak filtre çubuğu (personel, il, kelime). Toplantılar: Yaklaşan / Geçmiş. Durumlar: Tümü / Tekrar aranacak / Reddetti. Not ve toplantılar onaylı silinebilir. 12'şer kayıt, "Daha fazla göster" |
| Bölgeler | — | Kapsanan il / bölgeli / bölgesiz personel sayıları, bölge bekleyen personel listesi, il kartları (kim çalışıyor, not ve yaklaşan toplantı sayısı) |

**Personel çekmecesi** (bir kişiye tıklanınca sağdan açılır) kendi sekmelerine sahiptir:
Özet (sayılar, son giriş, son not, hesap açılışı) · Kayıtlar (notlar / toplantılar / durumlar) · Bölgeler (il/ilçe seçici, kaydet / geri al) · Hesap (şifre sıfırlama; onaylı pasife alma / yeniden açma).

**Yeni personel** penceresi üç adımlıdır: Kimlik (ad, kullanıcı adı, şifre — rastgele oluşturma düğmesiyle) → Rol (kart seçimi) → Bölge (yalnız personel için). Oluşturulan kişinin çekmecesi otomatik açılır.

Analitik veriler son 300 not / 300 toplantı / 300 durum kaydını kapsar.

---

## 5. Teknoloji Yığını

| Katman | Teknoloji |
|---|---|
| Arayüz | React 19, Next.js 16 kalıbında sayfalar, vinext (Vite tabanlı) |
| Dil | TypeScript |
| Stil | Tailwind CSS 4 + özel CSS değişkenleri (`app/globals.css`), shadcn/ui bileşenleri, lucide-react ikonlar |
| Sunucu/API | Cloudflare Workers üzerinde vinext sunucu işleyicisi (`worker/index.ts` → `vinext/server/fetch-handler`) |
| Veritabanı | Cloudflare D1 (SQLite) — binding: `FOLLOW_UPS`, veritabanı adı: `isletme-takip` |
| Dış veri | Google Places API (New) — Text Search; google maps gömülü görünüm (anahtarsız yedek) |
| Konum verisi | `lib/turkey.json` (81 il, ilçeler, bölge eşlemesi, sınırlar) — kaynak/lisans: `public/licenses/` |
| Barındırma | Cloudflare Workers (`*.workers.dev`) |

---

## 6. Mimari ve Dosya Yapısı

```
app/
  layout.tsx              Kök düzen, sayfa başlığı
  page.tsx                Ana sayfa -> <Directory/>
  directory.tsx           Ana ekran: arama, sonuçlar, modallar, oturum kapısı, sekmeler
  login.tsx               Kullanıcı adı + şifre giriş ekranı
  admin.tsx               Yönetim paneli (sekmeler, personel çekmecesi, yeni personel penceresi)
  admin.css               Yönetim paneli stilleri (`ap-` önekli sınıflar)
  follow-up.tsx           Takip bileşenleri: durum düğmeleri, not/toplantı editörü, listeler
  turkey-map.tsx          Türkiye haritası (il seçimi)
  modal.tsx               Genel amaçlı pencere
  api/
    auth/route.ts         Oturum: GET (ben kimim), POST login/logout
    admin/route.ts        Yönetim API: kullanıcı listesi/analitik, oluşturma, aktiflik, şifre, bölgeler
    isletmeler/route.ts   Google Places araması (oturum + bölge yetkisi denetimiyle)
    takip/route.ts        Not/toplantı/durum kayıtları (oturum + bölge görünürlüğü)
lib/
  directory.ts            Bölgeler, iller, arama metni, harita bağlantıları, territoryAllows()
  follow-up.ts            Takip tipleri, tarih helpers, mutation tipleri
  server-auth.ts          Sunucu tarafı: şifre hash/verify (PBKDF2), oturum oluşturma/okuma
  turkey.json             İl/ilçe/bölge verisi
  utils.ts                Yardımcılar
drizzle/
  0000_business_follow_up.sql   İlk tablolar: business_statuses, business_notes, business_meetings
  0001_panel_users.sql          users, sessions, territories + kayıtlara province/district/username/place_name
worker/index.ts           Cloudflare Worker giriş noktası
vite.config.ts            vinext + Cloudflare eklentisi; D1 binding tanımı
scripts/                  Çalıştırma/build yardımcıları (run-framework.mjs vb.)
public/                   favicon, lisanslar, harita verisi, görseller
design-system/            UI/UX Pro Max skill çıktısı (MASTER.md tasarım sistemi)
```

### Akış özeti

1. Tarayıcı açılır → `/api/auth` ile oturum kontrolü. Oturum yoksa giriş ekranı.
2. Personel girişinden sonra atadığı bölgelerle arama ekranı hazır gelir.
3. Arama `/api/isletmeler` POST ile sunucuya gider; sunucu oturumu ve bölge yetkisini doğrular, Google Places API'yi çağırır, sonuçları il/ilçe/bölgeye göre filtreleyip döndürür.
4. Sonuç kartlarındaki takip işlemleri `/api/takip` ile D1'e yazılır/okunur; görünürlük bölgeye göredir.
5. Yönetici `/api/admin` ile kullanıcıları ve analitiği görür/yönetir.

---

## 7. Veritabanı (D1)

Veritabanı adı: `isletme-takip`. Uygulama kodunda binding adı: `FOLLOW_UPS`.

### Tablolar

| Tablo | Alanlar | Açıklama |
|---|---|---|
| `users` | `id` (UUID), `username` (unique), `password_hash`, `display_name`, `role` (`admin`/`staff`), `active` (1/0), `last_login_at`, `created_at` | Panel kullanıcıları |
| `sessions` | `token` (PK), `user_id`, `expires_at` | Oturumlar (7 gün) |
| `territories` | `user_id`, `province`, `district` (`''` = ilin tamamı), PK üçlüsü | İl/ilçe atamaları |
| `business_statuses` | `owner_id`, `place_id`, `status` (`rejected`/`callback`), `province`, `district`, `username`, `place_name` | PK: (owner_id, place_id) |
| `business_notes` | `id`, `owner_id`, `place_id`, `body`, `created_at`, `province`, `district`, `username`, `place_name` | Notlar |
| `business_meetings` | `id`, `owner_id`, `place_id`, `meeting_date`, `meeting_time`, `province`, `district`, `username`, `place_name` | Toplantılar |

- `owner_id`, kaydı yazan kullanıcının `users.id` değeridir.
- `username` ve `place_name` kayıt anında anlık görüntü olarak saklanır (kullanıcı/işletme adı sonradan değişse de kayıt korunur).
- Eski kayıtlar (yeni sistem öncesi) `province/district/username` boş olabilir; sadece yönetici görür, etiket "Eski kayıt" olur.

### Migration'lar

```sh
# İlk kurulum
npx wrangler d1 execute isletme-takip --remote --file drizzle/0000_business_follow_up.sql
# Panel sistemi
npx wrangler d1 execute isletme-takip --remote --file drizzle/0001_panel_users.sql
```

---

## 8. API Referansı

Tüm yanıtlar `Cache-Control: private, no-store` ile döner. Yetkisiz/oturumsuz istekler `401`, yetki dışı bölge `403` döner.

### `GET /api/auth`

Oturumdaki kullanıcıyı döner: `{ user: { id, username, displayName, role, active, territories: [{province, district}] } }`. Oturum yoksa `401`.

### `POST /api/auth`

| `action` | Gövde | Sonuç |
|---|---|---|
| `login` | `{ username, password }` | Başarıda kullanıcı + `Set-Cookie: session=...`. Hatalı bilgi `401`, pasif hesap `403` |
| `logout` | — | Oturumu siler, çerezi temizler |

### `POST /api/isletmeler`

Gövde: `{ keyword, region, province, district, pageToken }`

- Oturum gerekli (`401`). Personel için bölge yetkisi gerekli (`403`, mesaj: *"Bu il için yetkiniz yok..."*).
- Yanıt: `{ businesses: Business[], nextPageToken }`. Anahtar yoksa `503` (arayüz harita moduna düşer).
- `GET /api/isletmeler` → `{ live: boolean }` (canlı arama anahtarı tanımlı mı).

`Business`: `id, name, category, province, district, region, address, phone, website, maps, rating, ratingCount, hours, openNow, status, attributions`.

### `/api/takip`

Oturum gerekli (`401`). Personel kayıtları yalnız atandığı il/ilçede ekleyebilir (`403`); listeler bölge görünürlüğüne göredir.

- `GET ?view=summary` → o bölgelerdeki işletmeler için `{ placeId, status, notes, meetings }` özetleri (sonuç kartlarındaki sayaçlar).
- `GET ?view=notes&page=N` / `?view=meetings&page=N` → sayfalı kayıtlar (sayfa başına 10) + `more`.
- `POST` gövdesi `action` alanına göre:
  - `status`: `{ placeId, status: "rejected" | "callback" | null, province, district, name }`
  - `note`: `{ id (UUID), placeId, body, province, district, name }`
  - `meeting`: `{ id (UUID), placeId, date (YYYY-MM-DD), time (HH:MM), province, district, name }`
  - `delete-note` / `delete-meeting`: `{ id }` — personel yalnız kendi kaydını, yönetici her kaydı silebilir.

### `/api/admin` (yalnızca `admin`, değilse `403`)

- `GET` → `{ users[], notes[], meetings[], statuses[], totals }`
  - Kullanıcı satırı: kimlik bilgileri, bölgeler, `notes/meetings/rejected/callback` sayıları, `activity` toplamı, `lastLoginAt`, `lastNoteAt`.
  - `notes/meetings/statuses`: en güncel 300'er kayıt (içerik dahil).
  - `totals`: `{ users, activeUsers, notesThisWeek, upcomingMeetings }`.
- `POST` gövdesi `action` alanına göre:
  - `create-user`: `{ displayName, username, password, role, territories[] }`
  - `set-active`: `{ userId, active }` (kendini pasife alma engellenir)
  - `reset-password`: `{ userId, password }` (kullanıcının oturumları da silinir)
  - `set-territories`: `{ userId, territories[] }` (il/ilçe doğrulanır)

---

## 9. Ortam Değişkenleri ve Gizli Bilgiler

| Ad | Nerede | Açıklama |
|---|---|---|
| `GOOGLE_PLACES_API_KEY` | Cloudflare secret **veya** yerel `.dev.vars` | Google Places API (New) anahtarı. İstemciye gönderilmez, sadece sunucudan kullanılır. Yoksa site harita modunda çalışır |
| D1 binding `FOLLOW_UPS` | `dist/server/wrangler.json` (build çıktısı) | `isletme-takip` veritabanına bağlanır |

Anahtarı Worker'a tanımlama:

```sh
printf %s "$GOOGLE_PLACES_API_KEY" | npx wrangler secret put GOOGLE_PLACES_API_KEY --config dist/server/wrangler.json
```

Yerelde `.dev.vars` dosyasına `GOOGLE_PLACES_API_KEY=...` yazılır (`.gitignore`'da vardır, commit edilmez).

> Not: Uygulama Google sonuçlarını kalıcı saklamaz; her arama anlık yapılır. Telefon/puan/web sitesi alanları Text Search Enterprise kapsamında faturalandırılabilir; Google bir sorguda sayfalar toplamında en fazla 60 sonuç döndürür.

---

## 10. Google Places Entegrasyonu

- Uç nokta: `POST https://places.googleapis.com/v1/places:searchText` (`app/api/isletmeler/route.ts`)
- Alan maskesi: ad, kategori, adres bileşenleri, telefon, web sitesi, harita linki, puan, yorum sayısı, çalışma saatleri, durum, atıflar.
- Arama, seçilen il/ilçenin sınır dikdörtgeniyle (`locationRestriction`) kısıtlanır; dönen her sonuç il/ilçe/bölge ile eşleştirilir ve seçilen kapsama uymayanlar elenir.
- Yetki denetimi Google çağrısından **önce** yapılır (yetkisiz istek Google'a hiç gitmez).
- Kota hatası (`429`) kullanıcıya anlaşılır mesajla döner.

---

## 11. Çalıştırma

```sh
npm ci
npm run dev        # geliştirme sunucusu (port 5173)
npm run build      # üretim build'i (dist/ altına)
npm run start      # üretim build'ini yerelde wrangler ile sunar (pozisyon 8787 civarı)
```

Yerel canlı arama için `.dev.vars` içine `GOOGLE_PLACES_API_KEY` ekleyin (bkz. Bölüm 9).

---

## 12. Canlıya Alma (Cloudflare Workers)

1. Bağımlılıklar ve build:
   ```sh
   npm ci && npm run build
   ```
2. `dist/server/wrangler.json` içindeki Worker adını ve D1 `database_id` değerini gerçek değerlerle güncelleyin (build her seferinde şablon değerleri üretir):
   - `name`: `isletme-arama`
   - `d1_databases[0].database_id`: `isletme-takip` veritabanının gerçek kimliği
3. Veritabanını oluşturun (ilk seferde) ve migration'ları uygulayın (Bölüm 7).
4. İlk yöneticiyi seed edin (Bölüm 2.3).
5. Google anahtarını secret olarak tanımlayın (Bölüm 9).
6. Yayınlayın:
   ```sh
   npx wrangler deploy --config dist/server/wrangler.json
   ```
7. `workers.dev` adresi kapalıysa açın (ilk yayınlarda gerekebilir):
   ```sh
   curl -X POST -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
     -d '{"enabled":true}' \
     https://api.cloudflare.com/client/v4/accounts/<account_id>/workers/scripts/isletme-arama/subdomain
   ```
8. Doğrulama:
   ```sh
   curl -A "Mozilla/5.0" https://isletme-arama.erdibaba3.workers.dev/api/isletmeler
   # -> {"live":true}
   ```
   > Bot korumasına takılmamak için test isteklerinde tarayıcı User-Agent kullanın.

Cloudflare API belirteci ile çalışmak için `CLOUDFLARE_API_TOKEN` ve `CLOUDFLARE_ACCOUNT_ID` ortam değişkenlerini kullanın. Panel dağıtımı için gerekli yetkiler: Workers Scripts Write, D1 Write/Read, Workers Metadata Read, Account Settings Read/Write.

---

## 13. Tasarım Sistemi

- Koyu tema; renkler CSS değişkenleriyle tanımlı (`app/globals.css`): `--bg`, `--panel`, `--border`, `--text`, `--muted`, `--accent` (lime), `--accent-ink` vb.
- Sayfa genişliği her ekranda sabit: içerik en fazla **1280px**, ortalı. Sekmeler ve görünümler arası genişlik zıplaması engellenmiştir.
- Kaydırma çubuğu her zaman ayrılmış alana sahip (`scrollbar-gutter: stable` + sabit kaydırma) — içerik uzayıp kısalınca genişlik kaymaz.
- Yönetim paneli `app/admin.css` içinde `ap-` önekli, kendi başına yeterli bir stil setine sahiptir. Boşluk ölçeği 4·8·12·16·24·32·40·56px; bölümler arası 40px, kart iç boşluğu 32px. Üç sekme tipi: ana (alt çizgili), alt (segment), kart içi (hap). Kişi ayrıntıları sağdan açılan çekmecede, yeni kayıt formu ortalı pencerede açılır.
- Tasarım üretiminde **UI/UX Pro Max** skill'i kullanılmıştır (yerel kurulum: `~/.agents/skills/ui-ux-pro-max`); üretilen sistem `design-system/isletme-arama-yonetim-paneli/MASTER.md` dosyasında saklanır. Dense dashboard deseni: yan menü + KPI şeridi + filtrelenebilir tablo + detay paneli.

---

## 14. Sorun Giderme

| Belirti | Olası sebep ve çözüm |
|---|---|
| `{"live":false}` | Anahtar secret'ı yeni tanımlandıysa yayılması birkaç saniye sürebilir; tekrar kontrol edin. Hâlâ false ise secret'ın Worker'da olduğunu listeleyin, gerekirse `wrangler secret put` ile yenileyin |
| Arama `401` "giriş yapın" | Oturum yok/süresi dolmuş. Giriş yapın |
| Arama/kayıt `403` "yetkiniz yok" | İstenen il/ilçe atama dışında (Bölüm 3). Yönetici panelinden bölgeyi kontrol edin |
| Worker yayınlandı ama `workers.dev` adresi 404 | Script subdomain'i kapalı olabilir; Bölüm 12 adım 7'deki POST ile açın |
| Eski görünüm kalmış hissi | Tarayıcı CSS önbelleği: sayfayı yenileyin (gerekirse sert yenileme). CSS dosyaları içerik karmalı isimle sunulur |
| curl ile testte `403 error code: 1010` | Cloudflare bot koruması; locale `Mozilla/5.0` User-Agent ile deneyin |
| D1 bağlama hatası | `dist/server/wrangler.json` içindeki `database_id` şablonda kalmış olabilir; Bölüm 12 adım 2'yi tekrarlayın |

---

## 15. Bilinen Sınırlamalar

- Google kotası: sorgu başına sayfalar toplamında en fazla 60 sonuç; sayfa 20'şer.
- Yönetici şifreleri göremez (hash'li); sadece sıfırlayabilir. Personelin kendi şifresini değiştirmesi için ekran yoktur; yönetici sıfırlar.
- Analitik listeleri son 300 kaydı kapsar.
- Bölge ataması il/ilçe düzeyindedir; mahalle/sokak düzeyinde atama yoktur.
- Eski sistem kayıtları (il/ilçe bilgisi boş) yalnız yöneticiye görünür.

---

## 16. Sürüm ve Dağıtım Notları

- Kod: `main` dalından GitHub'a gönderilir (`erdinc11/isletme-arama`).
- GitHub Pages daha önce denendi, sonra kapatıldı ve `gh-pages` dalı silindi. Canlı ortam **Cloudflare Workers**'dır; Pages üzerinden yayın yapılmaz.
- Her dağıtımda `npm run build` + `dist/server/wrangler.json` düzeltmesi (isim + D1 kimliği) + `wrangler deploy` adımları izlenir.
