# Фотопортфолио и автоматизация для отелей

Состояние на 19 декабря 2026.

## Что опубликовано

- [Фотопортфолио](https://clubika.online/photography/) (EN) и [русская версия](https://clubika.online/photography/ru/). Восемь кейсов, 74 отобранных фото, EN / RU / LO / TH. Для каждого кейса есть самостоятельный URL. [Карта страниц](https://clubika.online/photography/sitemap.xml).
- [Дополнительные услуги](https://clubika.online/photography/#hotel-services) в конце самой галереи: сайт с прямыми заявками, шахматка, Google Maps и отзывы. Такой же обзор есть на [главной](https://clubika.online/ru/#hotel-tools).
- [Интерактивная шахматка EN](https://clubika.online/automation/) / [RU](https://clubika.online/automation/ru/): добавить, перенести или отменить тестовую бронь, ввести прямую бронь, закрыть даты, увидеть изменение доступности. Конфликтующие ручные брони отклоняются; день выезда не занят проживанием.
- Продакшен — [clubika.online](https://clubika.online/) через GitHub Pages. [Vercel](https://dom-hotel-photography.vercel.app/photography/) читает тот же `main`; для писем используем основной домен.

- [IreenKevin Guesthouse](https://clubika.online/photography/ireenkevin/) (Луангпрабанг): четыре финальных кадра, общий набор WebP для EN / RU / LO / TH.

## Где редактировать

| Что | Файлы |
| --- | --- |
| Главная EN/RU | `index.html`, `ru/index.html` |
| Витрина, кейсы и фото | `photography/`, каталоги `ru/`, `lo/`, `th/`, файлы `assets/<case>/*.webp` внутри раздела |
| Стиль витрины и блока услуг | `photography/site.css` |
| Шахматка | `automation/index.html`, `automation/ru/index.html`, `demo.css`, `demo.js`, `inventory.js` |

При добавлении кейса обновить четыре индекса, четыре страницы кейса, `sitemap.xml`, локализованные подписи, canonical / hreflang и Open Graph. Публиковать только согласованные финальные изображения без EXIF/XMP; исходники, частные переписки и данные гостей не коммитить. Описывать подтверждённый объём работы, не приписывать рост выручки и разработку сайта фотокейсу.

## Проверка перед публикацией

Для предыдущего релиза проверены 32 фотостраницы и 70 WebP, ссылки, альтернативы языков и метаданные. Четыре индекса проверены в Chromium на ширинах 320, 390 и 1440 px: семь карточек, три блока услуг, переход в рабочее демо. В демо EN/RU проверены добавление, перенос и отмена, ручная бронь, пересечение дат и сброс. Развёрнутые индексы и CSS сверены с файлами релиза. После нового релиза отдельно проверить основной домен: кэш GitHub Pages иногда обновляется позже Vercel.

## Граница демо и подключения

Демо работает на вымышленных датах в браузере и не обращается к Booking.com, Trip.com, Agoda, Google Sheets или Calendar. Для живых каналов требуется разрешение объекта и поддерживаемый менеджер каналов; практический маршрут начинается с проверки уже установленной системы. Изменения наличия номеров и изменения самой брони гостя — разные операции. [Booking.com Connectivity](https://connect.booking.com/) · [Trip.com eBooking FAQ](https://www.trip.com/list-your-property/faq.html) · [Expedia Connectivity](https://developers.expediagroup.com/supply/lodging).
