/**
 * What iot reports to the system health of admin (message `getHealth`, `common.supportedMessages.health`): what only
 * the adapter knows. A finding is a condition, not an event: it is reported as long as it is true, and admin drops it
 * when it is no longer reported.
 */
import { licenseNotice } from './licenseNotice';

type Languages = 'en' | 'de' | 'ru' | 'pt' | 'nl' | 'fr' | 'it' | 'es' | 'pl' | 'uk' | 'zh-cn';
type Texts = Record<Languages, string>;

/** One finding, as admin wants it */
export interface HealthFinding {
    check: string;
    severity: 'error' | 'warning' | 'info';
    lens?: 'running' | 'config' | 'devices' | 'security' | 'recovery' | 'tidy';
    subject?: string;
    title: Texts;
    message: Texts;
    link?: string;
}

/** What the adapter knows, see {@link healthFindings} */
export interface HealthInput {
    /** The end of the license from iobroker.pro: `null` - not read yet, `--` - the user has no license */
    validTill: string | null;
    /** iobroker.pro rejected the user or the password */
    loginRejected: boolean;
    /** The cloud closed the connection several times shortly after connecting: another system uses the account */
    accountShared: boolean;
}

const LICENSE_PAGE = 'https://iobroker.pro';

const LANGUAGES: Languages[] = ['en', 'de', 'ru', 'pt', 'nl', 'fr', 'it', 'es', 'pl', 'uk', 'zh-cn'];

const TEXTS: Record<string, Texts> = {
    licenseExpiresTitle: {
        en: 'Licenses that expire soon',
        de: 'Lizenzen, die bald ablaufen',
        ru: 'Лицензии, срок действия которых скоро истекает',
        pt: 'Licenças que expiram em breve',
        nl: 'Licenties die binnenkort verlopen',
        fr: 'Licences qui expirent bientôt',
        it: 'Licenze in scadenza',
        es: 'Licencias que caducan pronto',
        pl: 'Licencje, które wkrótce wygasają',
        uk: 'Ліцензії, термін дії яких скоро закінчується',
        'zh-cn': '即将到期的许可证',
    },
    licenseExpires: {
        en: 'The ioBroker.pro license of the iot adapter ends on %s',
        de: 'Die ioBroker.pro-Lizenz des iot-Adapters endet am %s',
        ru: 'Лицензия ioBroker.pro адаптера iot заканчивается %s',
        pt: 'A licença ioBroker.pro do adaptador iot termina em %s',
        nl: 'De ioBroker.pro-licentie van de iot-adapter eindigt op %s',
        fr: "La licence ioBroker.pro de l'adaptateur iot se termine le %s",
        it: "La licenza ioBroker.pro dell'adattatore iot termina il %s",
        es: 'La licencia ioBroker.pro del adaptador iot termina el %s',
        pl: 'Licencja ioBroker.pro adaptera iot kończy się %s',
        uk: 'Ліцензія ioBroker.pro адаптера iot закінчується %s',
        'zh-cn': 'iot 适配器的 ioBroker.pro 许可证将于 %s 到期',
    },
    licenseExpiredTitle: {
        en: 'Licenses that have expired',
        de: 'Abgelaufene Lizenzen',
        ru: 'Истёкшие лицензии',
        pt: 'Licenças expiradas',
        nl: 'Verlopen licenties',
        fr: 'Licences expirées',
        it: 'Licenze scadute',
        es: 'Licencias caducadas',
        pl: 'Wygasłe licencje',
        uk: 'Ліцензії, термін дії яких закінчився',
        'zh-cn': '已过期的许可证',
    },
    licenseExpired: {
        en: 'The ioBroker.pro license of the iot adapter ended on %s',
        de: 'Die ioBroker.pro-Lizenz des iot-Adapters ist am %s abgelaufen',
        ru: 'Лицензия ioBroker.pro адаптера iot истекла %s',
        pt: 'A licença ioBroker.pro do adaptador iot terminou em %s',
        nl: 'De ioBroker.pro-licentie van de iot-adapter is op %s verlopen',
        fr: "La licence ioBroker.pro de l'adaptateur iot a expiré le %s",
        it: "La licenza ioBroker.pro dell'adattatore iot è scaduta il %s",
        es: 'La licencia ioBroker.pro del adaptador iot caducó el %s',
        pl: 'Licencja ioBroker.pro adaptera iot wygasła %s',
        uk: 'Термін дії ліцензії ioBroker.pro адаптера iot закінчився %s',
        'zh-cn': 'iot 适配器的 ioBroker.pro 许可证已于 %s 到期',
    },
    loginRejectedTitle: {
        en: 'Logins that are rejected',
        de: 'Abgelehnte Anmeldungen',
        ru: 'Отклонённые входы',
        pt: 'Logins rejeitados',
        nl: 'Geweigerde aanmeldingen',
        fr: 'Connexions refusées',
        it: 'Accessi rifiutati',
        es: 'Inicios de sesión rechazados',
        pl: 'Odrzucone logowania',
        uk: 'Відхилені входи',
        'zh-cn': '被拒绝的登录',
    },
    loginRejected: {
        en: 'iobroker.pro rejects the user or the password of the iot adapter',
        de: 'iobroker.pro lehnt den Benutzer oder das Passwort des iot-Adapters ab',
        ru: 'iobroker.pro отклоняет пользователя или пароль адаптера iot',
        pt: 'iobroker.pro rejeita o utilizador ou a palavra-passe do adaptador iot',
        nl: 'iobroker.pro weigert de gebruiker of het wachtwoord van de iot-adapter',
        fr: "iobroker.pro refuse l'utilisateur ou le mot de passe de l'adaptateur iot",
        it: "iobroker.pro rifiuta l'utente o la password dell'adattatore iot",
        es: 'iobroker.pro rechaza el usuario o la contraseña del adaptador iot',
        pl: 'iobroker.pro odrzuca użytkownika lub hasło adaptera iot',
        uk: 'iobroker.pro відхиляє користувача або пароль адаптера iot',
        'zh-cn': 'iobroker.pro 拒绝了 iot 适配器的用户名或密码',
    },
    accountSharedTitle: {
        en: 'Accounts used by two systems',
        de: 'Konten, die zwei Systeme nutzen',
        ru: 'Учётные записи, используемые двумя системами',
        pt: 'Contas usadas por dois sistemas',
        nl: 'Accounts die door twee systemen worden gebruikt',
        fr: 'Comptes utilisés par deux systèmes',
        it: 'Account usati da due sistemi',
        es: 'Cuentas usadas por dos sistemas',
        pl: 'Konta używane przez dwa systemy',
        uk: 'Облікові записи, які використовують дві системи',
        'zh-cn': '被两个系统使用的账户',
    },
    accountShared: {
        en: 'The cloud closes the connection of the iot adapter right after connecting: probably another ioBroker system uses the same iobroker.pro account, e.g. an old or a test system',
        de: 'Die Cloud trennt die Verbindung des iot-Adapters gleich nach dem Verbinden: wahrscheinlich nutzt ein anderes ioBroker-System dasselbe iobroker.pro-Konto, z. B. ein altes oder ein Testsystem',
        ru: 'Облако разрывает соединение адаптера iot сразу после подключения: вероятно, другая система ioBroker использует ту же учётную запись iobroker.pro, например старая или тестовая',
        pt: 'A nuvem fecha a ligação do adaptador iot logo após a ligação: provavelmente outro sistema ioBroker usa a mesma conta iobroker.pro, p. ex. um sistema antigo ou de teste',
        nl: 'De cloud verbreekt de verbinding van de iot-adapter direct na het verbinden: waarschijnlijk gebruikt een ander ioBroker-systeem hetzelfde iobroker.pro-account, bijv. een oud of een testsysteem',
        fr: "Le cloud ferme la connexion de l'adaptateur iot juste après la connexion : un autre système ioBroker utilise probablement le même compte iobroker.pro, p. ex. un ancien système ou un système de test",
        it: "Il cloud chiude la connessione dell'adattatore iot subito dopo la connessione: probabilmente un altro sistema ioBroker usa lo stesso account iobroker.pro, ad es. un sistema vecchio o di prova",
        es: 'La nube cierra la conexión del adaptador iot justo después de conectar: probablemente otro sistema ioBroker usa la misma cuenta de iobroker.pro, p. ej. un sistema antiguo o de prueba',
        pl: 'Chmura zamyka połączenie adaptera iot zaraz po połączeniu: prawdopodobnie inny system ioBroker używa tego samego konta iobroker.pro, np. stary lub testowy',
        uk: 'Хмара розриває зʼєднання адаптера iot одразу після підключення: ймовірно, інша система ioBroker використовує той самий обліковий запис iobroker.pro, наприклад стара або тестова',
        'zh-cn':
            '云端在连接后立即关闭 iot 适配器的连接：可能有另一个 ioBroker 系统（例如旧系统或测试系统）在使用同一个 iobroker.pro 账户',
    },
};

/** A text in all languages, with the date in the format of each language */
function withDate(texts: Texts, date: Date): Texts {
    const result = {} as Texts;
    for (const lang of LANGUAGES) {
        let day: string;
        try {
            day = date.toLocaleDateString(lang === 'zh-cn' ? 'zh-CN' : lang, { timeZone: 'UTC' });
        } catch {
            day = date.toISOString().substring(0, 10);
        }
        result[lang] = texts[lang].replace('%s', day);
    }
    return result;
}

/**
 * The findings of the adapter now
 *
 * @param input what the adapter knows
 * @param now the current time, in ms
 */
export function healthFindings(input: HealthInput, now: number = Date.now()): HealthFinding[] {
    const findings: HealthFinding[] = [];
    if (input.validTill && input.validTill !== '--') {
        const end = new Date(input.validTill);
        const notice = licenseNotice(end, now);
        if (notice?.kind === 'expiring') {
            findings.push({
                check: 'licenseExpires',
                severity: 'warning',
                lens: 'config',
                title: TEXTS.licenseExpiresTitle,
                message: withDate(TEXTS.licenseExpires, end),
                link: LICENSE_PAGE,
            });
        } else if (notice?.kind === 'expired') {
            findings.push({
                check: 'licenseExpired',
                severity: 'error',
                lens: 'config',
                title: TEXTS.licenseExpiredTitle,
                message: withDate(TEXTS.licenseExpired, end),
                link: LICENSE_PAGE,
            });
        }
    }
    if (input.loginRejected) {
        // the settings of the instance: admin links there without a link
        findings.push({
            check: 'loginRejected',
            severity: 'error',
            lens: 'config',
            title: TEXTS.loginRejectedTitle,
            message: TEXTS.loginRejected,
        });
    }
    if (input.accountShared) {
        findings.push({
            check: 'accountShared',
            severity: 'error',
            lens: 'running',
            title: TEXTS.accountSharedTitle,
            message: TEXTS.accountShared,
        });
    }
    return findings;
}
