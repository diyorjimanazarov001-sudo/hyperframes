# Oltin signal — XAUUSD PWA

Telefon uchun o‘rnatiladigan, faqat indikator signallarini ko‘rsatuvchi web-ilova. Buy/sell order yubormaydi va Alpari hisobiga ulanmaydi.

## Ishlash tartibi

- Public XAU spot narxini `api.gold-api.com` dan API kalitisiz oladi.
- Ilova ochiq va ekranda turganda narxni har 30 soniyada tekshiradi.
- 5 daqiqalik shamlarni telefonda yig‘adi; EMA 20/50 kesishmasi hamda RSI 14 filtri mos bo‘lganda signal ko‘rsatadi.
- Dastlabki signalga kamida 51 ta ketma-ket yopilgan sham kerak. Tarixiy narx olinmagani uchun bu taxminan 4 soat 15 daqiqa uzluksiz ishlashni anglatadi.
- 90 soniyadan uzun narx uzilishi sham tarixini bekor qiladi. iOS ilovani fon rejimida to‘xtatishi mumkin, shuning uchun ekranni qulflash yoki ilovadan chiqish warm-up’ni qayta boshlatishi mumkin.
- Public narx Alpari MT5 kotirovkasidan farq qilishi yoki kechikishi mumkin. Signal moliyaviy maslahat emas, natija kafolatlanmaydi.

## Ishga tushirish

Lokal tekshiruv:

```sh
cd apps/xauusd-signal-pwa
npm test
python3 -m http.server 8000
```

Kompyuterda `http://localhost:8000/` manzilini oching. iPhone’da PWA sifatida o‘rnatish uchun ilovani HTTPS orqali ochiladigan statik hosting’ga joylang, Safari’da sahifani oching va **Share → Add to Home Screen** ni tanlang. Hosting faqat fayllarni tarqatadi; narx yig‘ish va signal hisoblash telefonda bajariladi.

Internet va `api.gold-api.com` ga ulanish talab qilinadi. Feed ishlamasa, ilova xatoni ko‘rsatadi va soxta narx/signallar yaratmaydi.
