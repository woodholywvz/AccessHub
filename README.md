# AccessHub

AccessHub помогает заранее проверить, как пройти внутри здания. Посетитель задаёт требования к маршруту и сообщает о препятствиях. Организация публикует план, размечает проходы и проверяет сообщения.

## Запуск

Требуется Node.js 24 или новее. Внешние npm-пакеты для запуска не нужны.

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm start
```

Откройте [AccessHub](http://localhost:3000). Для карты заполните `DGIS_MAP_KEY`, для поиска и списка «В здании» — `DGIS_PLACES_KEY`. Ключ карты используется браузером. Ключ каталога читается сервером. Учебные здания и демонстрация маршрута доступны без ключей.

## Сценарий для хакатона

1. На главной откройте «Попробовать маршрут». На плане библиотеки показан путь от главного входа до стойки информации длиной 42 м.
2. Нажмите «Закрыть проход в демо». Перекрытый участок появится на плане, а маршрут пройдёт через боковой коридор и станет длиннее на 11 м.
3. В профиле укажите минимальную ширину и обязательные условия. Например, при ширине 125 см не подойдёт последний участок к стойке шириной 120 см.

Все три демонстрационных карточки помечены как учебные. Карточки реальных объектов загружаются из каталога 2ГИС. Точки, длины, ширину и условия проходов в реальном здании добавляет организация. Если у выбранной организации ещё нет собственного плана, AccessHub покажет общий план здания при его наличии.

## Для организации

Зарегистрируйтесь как организация, найдите свою карточку в 2ГИС и нажмите «Добавить план». Загрузите изображение этажа в JPG, PNG или WebP до 2 МБ. Добавьте точки на плане и соедините их проходами. Укажите ширину, длину и доступные средства навигации для каждого прохода. Для переходов между этажами соедините точки на разных этажах.

Сообщение посетителя с фото попадает на проверку. Подтверждённое препятствие исключает привязанный к нему проход из маршрута. После устранения проход снова учитывается. Для сообщения, где место указано только текстом, посетители видят описание препятствия.

Для демонстрации первый аккаунт организации, опубликовавший план, получает право редактировать его. Для работы с реальными организациями задайте длинный случайный `ORG_PUBLISH_SECRET` до открытия сервиса. Администратор проверяет право организации управлять местом и выдаёт код для конкретной карточки и адреса аккаунта.

```text
npm run invite -- <ID-места-2ГИС> <email-организации>
```

## Сервер и iPhone

При размещении укажите публичный HTTPS-адрес в `APP_ORIGIN`. Запускайте `npm start` на сервере с Node.js и подключите постоянный диск для базы и файлов. По умолчанию SQLite хранится в `data/`. Путь можно задать через `ACCESSHUB_DATA`.

В Spaceship Web Hosting разместите проект в отдельной папке приложения за пределами `public_html`. В cPanel → Setup Node.js App выберите Node.js 24, режим Production, корень домена как Application URL и `app.cjs` как Application startup file. В настройках приложения задайте `APP_ORIGIN`, ключи 2ГИС и секрет для кодов организаций. Папка `data/` должна быть доступна на запись и сохраняться между обновлениями приложения.

В Safari откройте HTTPS-версию сайта и выберите «Поделиться» → «На экран “Домой”». AccessHub запускается отдельным окном со своей иконкой. После первого успешного открытия учебный маршрут доступен офлайн. Поиск 2ГИС, регистрация и отправка сообщений требуют связи с сервером.

`npm test` проверяет основной маршрут, объезд, ограничения ширины и переходы между этажами.

## Размещение через Sites

Сборка `npm run build:sites` использует манифест `.openai/hosting.json` из рабочего каталога проекта Sites. Для сборки из отдельного репозитория можно передать его путь через `ACCESSHUB_SITES_MANIFEST`. Аккаунты, планы и сообщения сохраняются в D1, изображения — в R2. Основной вход работает по электронной почте и паролю. ChatGPT доступен как второй способ входа. В профиле можно подключить второй способ с тем же адресом почты. SQLite локального сервера остаётся отдельной базой.

Для выдачи кода организации задайте тот же `ORG_PUBLISH_SECRET`, который сохранён в окружении Sites. Код привязывается к ID места и адресу профиля AccessHub. Если секрет размещения хранится локально в `.env.sites.local`, используйте следующую команду.

```text
node --env-file=.env.sites.local server/claims.mjs <ID-места-2ГИС> <email-организации>
```

## Обложка

`public/assets/wayfinding-hero.webp` создана встроенным ImageGen.

> Use case: stylized-concept. Asset: ultrawide dark website hero background for AccessHub, an accessibility wayfinding app. Wide landscape 3:1 composition if possible. A refined high-end 3D editorial visualization of a public building indoor floor plan, floating at a subtle isometric angle in the RIGHT HALF only: translucent midnight blue glass walls, corridors and rooms on a square thin blue-black slab, thin cyan LED lines outlining walls, a single mint-green luminous wayfinding line winding through rooms with small mint pin dots. A subtle low-contrast square grid on the navy floor, faint deep blue atmosphere. The LEFT 48% must be completely empty, flat very dark navy #0c1728 fading seamlessly toward the artwork, reserved for white live website text. Full scene edge-to-edge, low dark palette, crisp professional futuristic architectural model, deep navy with controlled cyan and pastel mint accents. No lettering, no typography, no people, no logos, no clipboard, no UI, no framing. Keep floor model graceful, physically legible and mostly contained in the right half, on a plain deep navy backdrop.
