# İşletme Arama

Türkiye’de sektör veya işletme adıyla arama yapar. Sonuçları bölge, il ve ilçeye göre filtreler ve gruplar. Telefon, adres, web sitesi, puan ve çalışma saatleri Google kaydında yer aldığında gösterilir.

## Yerel önizleme

```sh
npm ci
npm run dev
```

Sunucu anahtarı olmadan arama Google Haritalar görünümünde açılır. Sonuçları site tablosunda göstermek için Google’ın [ücretsiz test anahtarını](https://developers.google.com/maps/demo-key) veya faturalandırması etkin bir Google Cloud projesindeki [Places API (New) anahtarını](https://developers.google.com/maps/documentation/places/web-service/get-api-key) kullanın. Yerelde `.dev.vars` dosyasına `GOOGLE_PLACES_API_KEY` ekleyin ve sunucuyu yeniden başlatın. Barındırılan Sites sürümünde aynı değeri gizli ortam değişkeni olarak ayarlayın. Anahtarı istemciye göndermeyin ve Google Cloud’da erişimini Places API ile kısıtlayın.

Telefon, puan ve web sitesi alanları [Text Search Enterprise](https://developers.google.com/maps/documentation/places/web-service/text-search) kapsamında faturalandırılabilir. Google, bir sorgu için sayfalar toplamında en fazla 60 sonuç döndürür. Uygulama Google sonuçlarını kalıcı olarak saklamaz.

## Konum verileri

- İl ve ilçe adları [Türkiye API](https://github.com/ubeydeozdmr/turkiye-api) üzerinden alınmıştır. Bölge eşlemesinde [Çankırı](https://www.cankiri.gov.tr/dagcilik) ve [Hakkâri](https://hakkari.ktb.gov.tr/TR-349419/konumu.html) için il kurumlarının bilgileri kullanılmıştır. [MIT lisansı](public/licenses/turkiye-api.txt).
- İl sınırları [geoBoundaries Türkiye ADM1](https://www.geoboundaries.org/api/current/gbOpen/TUR/ADM1/) ve [OpenStreetMap](https://www.openstreetmap.org/copyright) kaynaklıdır. Sınırlar Türkiye seçicisinde gösterim için sadeleştirilmiş ve piksel koordinatlarına dönüştürülmüştür. Uyarlanmış veri [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) lisansıyla sunulur.
