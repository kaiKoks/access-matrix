# Подключение матриц к Keycloak

## Перед встречей

Уточните DNS-имя приложения, адрес сервера Keycloak и имя корпоративного realm. Закажите сертификат на домен приложения и согласуйте группы сотрудников. Приложение ожидает размещение в корне сайта. Передайте администратору два клиентских JSON и таблицу ниже. В копии access-matrix-frontend.json замените все вхождения https://matrix.example.org на реальный адрес с портом, если он нестандартный. Сохраните завершающий слеш у redirect URI и post logout URI. Web origin укажите без слеша.

## Настройка в существующем realm

1. В Clients импортируйте access-matrix-backend.json. Это идентификатор API. Интерактивный вход, парольный вход и сервисная учётная запись выключены. Секрет приложению не требуется.
2. На вкладке Roles этого клиента создайте три клиентские роли вручную. Назначьте их согласованным группам. У пользователя с несколькими ролями действует старшая.
3. Импортируйте access-matrix-frontend.json. Оставьте Standard flow, PKCE S256 и точные адреса возврата. Проверьте default scopes basic, profile, roles и mapper access-matrix-api. Если Full Scope Allowed выключен, разрешите фронтенду получать три роли API через scope mappings. Не давайте пользователям административные права на сам Keycloak.
4. В Client scopes → Evaluate проверьте access token пользователя. Нужны RS256, typ Bearer, sub, exp, iat, azp равный access-matrix-frontend, aud с access-matrix-backend и resource_access.access-matrix-backend.roles. Для ФИО используется name, затем preferred_username. Для старых версий без basic проверьте наличие sub. Не пересылайте токены в чат.
5. Если импорт запрещён, воспроизведите параметры JSON вручную. Не импортируйте локальный realm в корпоративную среду.

| Роль клиента API | Доступ |
| --- | --- |
| viewer | Чтение каталога и экспорт видимых данных в Excel |
| operator | Просмотр и запуск одиночных и пакетных проверок |
| admin | Всё перечисленное, импорт, создание, изменение, перемещение и удаление матриц и папок |

## Развёртывание

В корневом .env для Compose или backend/.env при запуске напрямую укажите реальные значения. Адрес должен совпадать с публичным URL Keycloak и быть доступен браузеру и backend. API сверяет issuer с KEYCLOAK_URL/realms/KEYCLOAK_REALM.

    KEYCLOAK_URL=https://sso.example.org
    KEYCLOAK_REALM=corporate

Без этих настроек backend не запустится. React получает их из /api/auth/config. Токены остаются в памяти вкладки. Администраторские черновики хранятся в IndexedDB отдельно для каждого пользователя и realm. До обновления экспортируйте несохранённые старые черновики. Общие черновики прежней версии автоматически не открываются.

Контейнер frontend по умолчанию доступен лишь на 127.0.0.1:8080. Установите на хосте обратный прокси по образцу matrix.nginx.conf, замените домен и пути к сертификату и ключу. Проверьте конфигурацию командой nginx -t и перезагрузите Nginx. Если HTTPS уже обслуживает другой прокси, направьте его на frontend и согласуйте MATRIX_HTTP_BIND с сетевым администратором. Не открывайте внутренний HTTP в общую сеть.

    docker compose up -d --build

Проверка сертификатов включена для Keycloak и Zabbix. Если они используют внутренний УЦ, положите публичную цепочку УЦ в certs/corporate.pem без закрытых ключей. Вместо предыдущей команды выполните

    docker compose -f docker-compose.yml -f compose.ca.yml up -d --build

Для systemd задайте NODE_EXTRA_CA_CERTS до запуска Node.js. Убедитесь, что браузеры доверяют сертификатам обоих сайтов.

## Проверка после подключения

Проверьте вход и выход под каждой ролью, отказ для пользователя без роли и отсутствие доступа к /api/catalog без токена (401). С корректным токеном без нужной роли API вернёт 403. Если отсутствует aud, сервер вернёт 401. Проверяйте привязки групп и поля токена в Keycloak. После изменения роли повторите вход. Подписанный JWT действует до истечения срока, поэтому согласуйте короткое время жизни access token.

## Изолированный тест

Только для локального компьютера. Из корня в PowerShell выполните

    $env:MATRIX_TEST_PASSWORD = Read-Host 'Временный пароль от 16 символов' -MaskInput
    node keycloak/local-realm.mjs
    Remove-Item Env:MATRIX_TEST_PASSWORD
    docker compose -f keycloak/compose.local.yml up -d

Временные пользователи viewer, operator, admin и unassigned используют введённый пароль. Запускайте backend на хосте с KEYCLOAK_URL=http://127.0.0.1:18080, KEYCLOAK_REALM=matrix-local, CHECKER_MODE=mock и отдельной локальной PostgreSQL. Не используйте корпоративные .env. Для Vite откройте именно http://localhost:5173/. Тестовый Keycloak хранит данные в памяти. После проверки выполните

    docker compose -f keycloak/compose.local.yml down
    Remove-Item -LiteralPath .tmp/keycloak-import/matrix-local-realm.json

Файл импорта содержит временный пароль. Он исключён из Git. Для автоматических тестов backend и frontend запуск Keycloak, PostgreSQL и Zabbix не требуется.
