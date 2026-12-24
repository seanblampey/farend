// What login and start pages are called, in the languages that equipment comes in. A title made of nothing else says
// nothing about the device. Capitals, accents and punctuation don't matter.

/**
 * The way in, which can stand before or behind a real name: 'Cellar gateway login'. Words for a place as well belong in
 * PAGES instead: at a German doctor's, the 'Drucker Anmeldung' is the printer at reception.
 */
export const WAY_IN = `
log in | login | log on | logon | sign in | signin | sign on | login page | logon page | sign in page | login screen | login form | user login | admin login | web login
please log in | please login | please sign in | log in to | login to | log on to | logon to | sign in to | please log in to | please sign in to | welcome to
anmelden | bitte anmelden | anmelden am | anmelden bei | anmeldung am | anmeldung bei | einloggen | bitte einloggen | willkommen bei | willkommen im
se connecter | se connecter à | se connecter au | connectez-vous | connectez-vous à | veuillez vous connecter | connexion à | connexion au | s'identifier | identifiez-vous | bienvenue sur | bienvenue à | bienvenue au
iniciar sesión | iniciar sesión en | inicie sesión | inicia sesión | inicio de sesión | inicio de sesión en | bienvenido a | bienvenido al | bienvenidos a
iniciar sessão | iniciar sessão em | inicie sessão | início de sessão | fazer login | faça login | fazer logon | efetuar login | bem-vindo a | bem-vindo ao
accedi | accedi a | accedi al | effettua il login | effettua l'accesso | benvenuto in | benvenuti in | benvenuto su
inloggen | inloggen op | inloggen bij | aanmelden | aanmelden bij | welkom bij | welkom op
zaloguj | zaloguj się | zaloguj się do | logowanie | logowanie do | witamy w
войти | войти в систему | войдите | войдите в систему | вход в систему | авторизация | добро пожаловать в
увійти | увійти до системи | увійдіть | вхід до системи | вхід у систему | вхід в систему | авторизація | ласкаво просимо до
oturum aç | oturum açın | oturum açma | giriş yap | giriş yapın | kullanıcı girişi
ログイン | ログオン | サインイン | ログイン画面 | ログインページ | へようこそ
登录 | 登陆 | 登入 | 登錄 | 请登录 | 請登入 | 用户登录 | 用戶登入 | 使用者登入 | 登录页面 | 登入頁面 | 欢迎使用 | 歡迎使用
로그인 | 로그온 | 로그인 페이지 | 로그인 화면 | 사용자 로그인 | 관리자 로그인 | 에 오신 것을 환영합니다
logga in | logga in på | inloggning | välkommen till | log ind | log ind på | log på | velkommen til | logg inn | logg inn på | logg på | innlogging | pålogging
kirjaudu | kirjaudu sisään | kirjautuminen | sisäänkirjautuminen
přihlásit | přihlásit se | přihlásit se do | přihlášení | přihlášení do | přihlaste se | vítejte v
`;

/** Everything else such pages are called. These only count when there is nothing more to the title: 'Welcome', but not 'Welcome desk'. */
export const PAGES = `
home page | homepage | start page | startpage | main page | main menu | menu | index | welcome | overview | summary | dashboard | portal | web | web page | webpage | web ui | page
status | settings | preferences | setup | setup wizard | wizard | configuration | config | configurator | utility | admin | administrator | administration | admin panel | control panel | management | manager | console | interface
system | device | network | information | general | basic | user | users | account | app | application | document | authentication | authorization | required | failed | continue | session expired
loading | please wait | redirecting | opening | moved | object moved | permanently | temporarily | coming soon | under construction
error | not found | access denied | forbidden | unauthorized | unauthorised | not allowed | bad request | bad gateway | internal server error | service unavailable | service temporarily unavailable | gateway timeout | gateway time out
a | an | the | to | your | my | our | of | for | and | this | is | it | you | are | please | in | on | with | with your
anmeldung | benutzeranmeldung | startseite | hauptseite | willkommen | herzlich willkommen | übersicht | systemübersicht | hauptmenü | einstellungen | systemeinstellungen | systemstatus | verwaltung | konfiguration | einrichtung
weboberfläche | benutzeroberfläche | wird geladen | bitte | bitte warten | seite | zur | zum | der | die | das
connexion | page de connexion | authentification | identification | accueil | page d'accueil | bienvenue | vue d'ensemble | aperçu | menu principal | tableau de bord | paramètres | réglages | état | état du système | statut | chargement
chargement en cours | veuillez patienter | veuillez | de | du | la | le | les
acceso | acceder | ingresar | ingreso | entrar | autenticación | inicio | página | página de inicio | página de inicio de sesión | página principal | bienvenido | bienvenida | bienvenidos | resumen | vista general | descripción general
menú principal | panel de control | configuración | ajustes | estado | estado del sistema | administración | cargando | espere | por favor | un momento | del | el
acesso | autenticação | início | página inicial | bem-vindo | bem-vinda | bem-vindos | visão geral | resumo | painel | painel de controle | painel de controlo | configurações | configuração | definições | estado do sistema | administração
carregando | a carregar | aguarde | do | da
accesso | pagina di accesso | autenticazione | pagina iniziale | pagina principale | benvenuto | benvenuti | panoramica | riepilogo | menu principale | pannello di controllo | impostazioni | configurazione | stato | stato del sistema | amministrazione
gestione | caricamento | caricamento in corso | attendere | attendere prego | di | il
aanmelding | inlogpagina | aanmeldpagina | startpagina | beginpagina | hoofdpagina | welkom | overzicht | hoofdmenu | instellingen | beheer | systeembeheer | configuratie | bezig met laden | even geduld | a.u.b. | het | uw
strona logowania | panel logowania | strona główna | strona startowa | witaj | witamy | przegląd | podsumowanie | menu główne | panel sterowania | panel administracyjny | ustawienia | stan systemu | administracja | zarządzanie | konfiguracja
ładowanie | wczytywanie | proszę | proszę czekać
вход | страница входа | аутентификация | главная | главная страница | домашняя страница | начальная страница | стартовая страница | добро пожаловать | обзор | сводка | главное меню | меню | панель управления | настройки | настройка | параметры
состояние | состояние системы | статус | администрирование | управление | конфигурация | веб-интерфейс | загрузка | идёт загрузка | подождите | пожалуйста
вхід | сторінка входу | автентифікація | головна | головна сторінка | домашня сторінка | початкова сторінка | ласкаво просимо | вітаємо | огляд | головне меню | панель керування | налаштування | параметри | стан | стан системи | адміністрування | керування
управління | конфігурація | веб-інтерфейс | завантаження | зачекайте | будь ласка
giriş | giriş sayfası | ana sayfa | anasayfa | hoş geldiniz | hoşgeldiniz | genel bakış | özet | ana menü | kontrol paneli | ayarlar | sistem ayarları | durum | sistem durumu | yönetim | yönetim paneli | yönetici | yapılandırma | yükleniyor | lütfen bekleyin
ホーム | ホームページ | トップページ | スタートページ | ようこそ | 概要 | メニュー | メインメニュー | ダッシュボード | 設定 | 状態 | ステータス | 管理 | 管理者 | 認証 | 読み込み中 | お待ちください | しばらくお待ちください | 画面 | ページ | システム
首页 | 主页 | 欢迎 | 欢迎您 | 概览 | 概述 | 概况 | 总览 | 主菜单 | 菜单 | 控制台 | 控制面板 | 仪表盘 | 仪表板 | 设置 | 配置 | 状态 | 管理 | 管理员 | 后台 | 系统 | 用户 | 页面 | 界面 | 认证 | 加载中 | 正在加载 | 请稍候 | 请稍等
首頁 | 主頁 | 歡迎 | 歡迎您 | 總覽 | 概觀 | 概覽 | 主選單 | 選單 | 儀表板 | 設置 | 狀態 | 管理員 | 後台 | 系統 | 使用者 | 用戶 | 頁面 | 介面 | 認證 | 載入中 | 正在載入 | 請稍候 | 請稍等
홈 | 홈페이지 | 메인 페이지 | 메인 화면 | 시작 페이지 | 환영합니다 | 개요 | 요약 | 메뉴 | 주 메뉴 | 메인 메뉴 | 대시보드 | 제어판 | 설정 | 환경설정 | 환경 설정 | 상태 | 관리 | 관리자 | 인증 | 로딩 중 | 불러오는 중 | 잠시만 기다려 주세요 | 잠시만 기다려 주십시오 | 페이지 | 화면 | 시스템
hem | hemsida | startsida | inloggningssida | välkommen | översikt | huvudmeny | meny | kontrollpanel | inställningar | hantering | laddar | läser in | var god | vänta | vänligen
hjem | hjemmeside | startside | forside | loginside | velkommen | oversigt | hovedmenu | kontrolpanel | indstillinger | styring | indlæser | vent venligst | venligst
innloggingsside | påloggingsside | oversikt | hovedmeny | innstillinger | administrasjon | konfigurasjon | laster inn | vennligst vent | vennligst
koti | kotisivu | etusivu | aloitussivu | pääsivu | kirjautumissivu | tervetuloa | yleiskatsaus | yhteenveto | päävalikko | valikko | ohjauspaneeli | asetukset | tila | järjestelmän tila | hallinta | ylläpito | määritykset | ladataan | odota | odota hetki
domů | úvod | úvodní stránka | domovská stránka | hlavní stránka | přihlašovací stránka | vítejte | přehled | hlavní menu | hlavní nabídka | ovládací panel | nastavení | stav | stav systému | správa | administrace | konfigurace | načítání | načítá se | čekejte | prosím
`;
