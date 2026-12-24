import { describe, expect, it } from 'vitest';
import { modelInTitle, nameInTitle, saysNothing } from './titles.ts';

describe('finding a name in the title of a web page', () => {
  const cases: [title: string, maker: string, model: string, name: string][] = [
    // The device's own name, beside the name of the software.
    ['vm-1 - Proxmox Virtual Environment', 'Dell', '', 'vm-1'],
    ['files - Synology DiskStation', 'Synology', '', 'files'],
    ['sbc-nas - Synology NAS', 'Synology', 'DS920+', 'sbc-nas'],
    ['attic - LuCI', 'TP-Link', '', 'attic'],
    ['fw.brewery.example - Login', '', '', 'fw.brewery.example'],
    ['Login | Cellar gateway', 'Netgear', '', 'Cellar gateway'],
    ['Intranet', 'HPE', '', 'Intranet'],
    ['S7-1200 station', 'Siemens', '', 'S7-1200 station'],
    ['AXIS Camera 3', 'Axis', '', 'AXIS Camera 3'],
    ['Warehouse - Line 2 - Live view', '', '', 'Warehouse - Line 2 - Live view'],
    ['Kitchen lamp - Main Menu', 'Espressif', '', 'Kitchen lamp'],
    ['Tower/Login', 'ASRock', '', 'Tower'],
    // The way in, before or behind the name.
    ['Paperless-ngx sign in', '', '', 'Paperless-ngx'],
    ['Log in to Paperless-ngx', '', '', 'Paperless-ngx'],
    ['Connexion à Paperless-ngx', '', '', 'Paperless-ngx'],
    ['Willkommen bei Paperless-ngx', '', '', 'Paperless-ngx'],
    ['Kellerrouter 登录', '', '', 'Kellerrouter'],
    ['仓库路由器登录', '', '', '仓库路由器'],
    ['欢迎使用Paperless-ngx', '', '', 'Paperless-ngx'],
    ['Paperless-ngxへようこそ', '', '', 'Paperless-ngx'],
    ['Paperless-ngx에 오신 것을 환영합니다', '', '', 'Paperless-ngx'],
    // What it is, not what it is called.
    ['APC | Log On', 'APC', '', ''],
    ['AXIS', 'Axis', '', ''],
    ['AXIS A1001', 'Axis', '', ''],
    ['AXIS P3245-LV Network Camera', 'Axis', '', ''],
    ['Yealink T46U Phone', 'Yealink', 'T46U', ''],
    ['Yealink T46U Phone', 'Yealink', '', ''],
    ['Brother HL-L2350DW series', 'Brother', 'HL-L2350DW series', ''],
    ['HP LaserJet Pro M404n - Status', 'HP', '', ''],
    ['Netgear Router Login', 'Netgear', '', ''],
    ['Router Login', '', '', ''],
    ['Router Anmeldung', '', '', ''],
    ['Anmeldung am Router', '', '', ''],
    ['Yealink Einstellungen', 'Yealink', '', ''],
    ['TP-LINK登录', 'TP-Link', '', ''],
    ['Unleashed Login', 'Ruckus', '', ''],
    ['Polycom - Configuration Utility', 'Poly', '', ''],
    ['Shelly Web UI', 'Espressif', '', ''],
    ['" + ID_EESX_Welcome + "', 'Dell', '', ''], // a page script, not a title
    ['{{ title }}', '', '', ''],
    ['Example Jet 4000', '', 'Example Jet 4000', ''],
    ['UniFi OS', 'Ubiquiti', 'UDM-Pro', ''],
    ['Aruba Instant On', 'HPE', '', ''],
    ['OpenWrt - LuCI', '', '', ''],
    ['Sign in to your account', '', '', ''],
    // Something a person installed is a fair thing to call the computer it is on, when there is nothing else.
    ['Home Assistant', 'Raspberry Pi', '', 'Home Assistant'],
    ['TrueNAS - 10.20.0.5', 'Supermicro', '', 'TrueNAS'],
    ['Login - Pi-hole', '', '', 'Pi-hole'],
    ['attic-pi - Home Assistant', '', '', 'attic-pi'],
    ['', 'HP', '', ''],
  ];
  for (const [title, maker, model, name] of cases) it(`${title || 'nothing'} from ${maker || 'nobody in particular'}`, () => expect(nameInTitle(title, maker, model)).toBe(name));
});

describe('finding a model in what a web page says', () => {
  it('needs the maker beside it', () => {
    const cases: [string, string, string][] = [
      ['NETGEAR GS110TP', 'Netgear', 'GS110TP'], ['Netgear Router Login', 'Netgear', ''], ['My blog', 'Netgear', ''], ['Netgear', 'Netgear', ''], ['anything 42', '', ''],
      ['HP LaserJet Pro M404n - Status', 'HP', 'LaserJet Pro M404n'], ['HP Color LaserJet MFP M281fdw', 'HP', 'Color LaserJet MFP M281fdw'],
      ['AXIS P3245-LV Network Camera', 'Axis', 'P3245-LV'], ['ASUS Wireless Router RT-AX88U - General', 'Asus', 'RT-AX88U'], ['TP-LINK Wireless N Router WR841N', 'TP-Link', 'WR841N'],
      ['NETGEAR GS110TP Web Management v2', 'Netgear', 'GS110TP'], ['AXIS Camera 3', 'Axis', ''], // the third one, not a model
      ['HP HTTP Server; HP ENVY 4520 series - F0V63A; Serial Number: SAMPLE; Built: Wed', 'HP', 'ENVY 4520'],
      ['ASUS RT-AX88U UPnP/1.1 MiniUPnPd/2.2', 'Asus', 'RT-AX88U'], ['Synology/DSM/7.2', 'Synology', ''], ['SSH-2.0-Cisco-1.25', 'Cisco', ''],
      ['Shopping 4000', 'HP', ''], // the letters of a maker inside another word are not the maker
    ];
    for (const [title, maker, model] of cases) expect(modelInTitle(title, maker), title).toBe(model);
  });
});

/** Logging in, the first page, welcome, an overview, the menu, settings, looking after it, and waiting. */
const SAY_NOTHING: Record<string, string[]> = {
  English: ['index', 'Login', 'Log On', 'WEB SERVICE', '404 Not Found', 'Document Error: Unauthorized', 'Error: the page could not be opened', 'Please sign in', 'Sign in to your account', 'Dashboard', 'Home Page', 'Welcome!', 'Main Menu', 'System Status', 'Setup Wizard', 'Management Console', 'Loading…', 'Welcome to nginx!', '10.20.0.5', 'Login | Home'],
  German: ['Anmeldung', 'Bitte anmelden', 'Startseite', 'Herzlich willkommen', 'Übersicht', 'UEBERSICHT...', 'Hauptmenü', 'Einstellungen', 'Verwaltung', 'Bitte warten'],
  French: ['Connexion', 'Se connecter', 'Page d’accueil', "Page d'accueil", 'Accueil', 'Bienvenue', 'Vue d’ensemble', 'Menu principal', 'Paramètres', 'ÉTAT DU SYSTÈME', 'Tableau de bord', 'Veuillez patienter'],
  Spanish: ['Iniciar sesión', 'Inicio de sesion', 'Página principal', 'Inicio', 'Bienvenido', 'Resumen', 'Menú principal', 'Configuración', 'Administración', 'Cargando...'],
  Portuguese: ['Iniciar sessão', 'Entrar', 'Fazer login', 'Página inicial', 'Bem-vindo', 'Visão geral', 'Menu principal', 'Configurações', 'Administração', 'Aguarde'],
  Italian: ['Accedi', 'Accesso', 'Pagina iniziale', 'Benvenuto', 'Panoramica', 'Menu principale', 'Impostazioni', 'Amministrazione', 'Attendere prego'],
  Dutch: ['Inloggen', 'Aanmelden', 'Startpagina', 'Welkom', 'Overzicht', 'Hoofdmenu', 'Instellingen', 'Beheer', 'Even geduld a.u.b.'],
  Polish: ['Zaloguj się', 'Logowanie', 'Strona główna', 'Witamy', 'Przegląd', 'Menu główne', 'Ustawienia', 'Administracja', 'Proszę czekać'],
  Russian: ['Вход', 'Вход в систему', 'Войти', 'Авторизация', 'Главная страница', 'Добро пожаловать', 'Обзор', 'Главное меню', 'Настройки', 'Управление', 'Подождите'],
  Ukrainian: ['Вхід', 'Увійти', 'Авторизація', 'Головна сторінка', 'Ласкаво просимо', 'Огляд', 'Головне меню', 'Налаштування', 'Керування', 'Зачекайте'],
  Turkish: ['Giriş', 'GİRİŞ YAP', 'Oturum Aç', 'Kullanıcı Girişi', 'Ana sayfa', 'Hoş geldiniz', 'Genel bakış', 'Ana menü', 'Ayarlar', 'Yönetim', 'Lütfen bekleyin'],
  Japanese: ['ログイン', 'ﾛｸﾞｲﾝ', 'ログイン画面', 'サインイン', 'ホーム', 'トップページ', 'ようこそ', '概要', 'メインメニュー', '設定', '管理画面', 'しばらくお待ちください'],
  'simplified Chinese': ['登录', '用户登录', '首页', '欢迎', '概览', '主菜单', '系统设置', '系统管理', '请稍候'],
  'traditional Chinese': ['登入', '使用者登入', '首頁', '歡迎', '總覽', '主選單', '系統設定', '系統管理', '請稍候'],
  Korean: ['로그인', '로그인 페이지', '홈', '시작 페이지', '환영합니다', '개요', '메인 메뉴', '설정', '시스템 관리', '잠시만 기다려 주세요'],
  Swedish: ['Logga in', 'Inloggning', 'Startsida', 'Välkommen', 'Översikt', 'Huvudmeny', 'Inställningar', 'Administration', 'Var god vänta'],
  Danish: ['Log ind', 'Log på', 'Startside', 'Forside', 'Velkommen', 'Oversigt', 'Hovedmenu', 'Indstillinger', 'Administration', 'Vent venligst'],
  Norwegian: ['Logg inn', 'Pålogging', 'Startside', 'Velkommen', 'Oversikt', 'Hovedmeny', 'Innstillinger', 'Administrasjon', 'Vennligst vent'],
  Finnish: ['Kirjaudu sisään', 'Kirjautuminen', 'Etusivu', 'Tervetuloa', 'Yleiskatsaus', 'Päävalikko', 'Asetukset', 'Hallinta', 'Odota hetki'],
  Czech: ['Přihlášení', 'Přihlásit se', 'Úvodní stránka', 'Vítejte', 'Přehled', 'Hlavní nabídka', 'Nastavení', 'Správa', 'Čekejte prosím'],
};
describe('titles that say nothing', () => {
  for (const [language, titles] of Object.entries(SAY_NOTHING)) it(`knows them in ${language}`, () => expect(titles.filter((t) => !saysNothing(t) || nameInTitle(t))).toEqual([]));
  it('keeps names that only have such a word in them', () => {
    const names = [
      'Cellar gateway', 'Home Assistant', 'Loginov family', 'Welcome desk', 'Loading dock', 'Home Server', 'Main panel', 'Info screen', 'Menu board', 'Control room', 'Service van', 'login.brewery.example', '205 Meeting room', // English
      'Drucker Anmeldung', 'Kamera Laden', 'Imprimante accueil', 'Cámara entrada', 'Stampante ingresso', 'Printer beheer 2', 'Камера вход', 'Склад у входа', 'Giriş kamerası', 'Ana', 'Skrivare hem', // a printer at reception, a camera at the door
      '管理室カメラ', '仓库登录机', '前台打印机', '홈 카메라', '관리실 카메라',
    ];
    expect(names.map((t) => (saysNothing(t) ? '' : nameInTitle(t)))).toEqual(names);
  });
});
