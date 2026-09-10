// Banner de consentimento de cookies (LGPD): o Google Analytics só é carregado
// depois que o usuário aceita explicitamente. A escolha fica salva no
// localStorage do próprio aparelho, então só é perguntada uma vez.
(function () {
    var GA_ID = 'G-JPRJ4FZFPM';
    var CHAVE_CONSENTIMENTO = 'churrasdora_cookie_consent';

    function carregarGoogleAnalytics() {
        if (window.__gaCarregado) return;
        window.__gaCarregado = true;

        var script = document.createElement('script');
        script.async = true;
        script.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
        document.head.appendChild(script);

        window.dataLayer = window.dataLayer || [];
        window.gtag = function () { window.dataLayer.push(arguments); };
        window.gtag('js', new Date());
        window.gtag('config', GA_ID, { anonymize_ip: true });
    }

    function salvarConsentimento(valor) {
        try { localStorage.setItem(CHAVE_CONSENTIMENTO, valor); } catch (e) { /* modo privado etc. */ }
    }

    function obterConsentimento() {
        try { return localStorage.getItem(CHAVE_CONSENTIMENTO); } catch (e) { return null; }
    }

    function esconderBanner() {
        var banner = document.getElementById('cookie-consent-banner');
        if (banner) banner.remove();
    }

    function mostrarBanner() {
        var banner = document.createElement('div');
        banner.id = 'cookie-consent-banner';
        banner.className = 'cookie-consent-banner';
        banner.setAttribute('role', 'dialog');
        banner.setAttribute('aria-label', 'Aviso de cookies');
        banner.innerHTML =
            '<p class="cookie-consent-text">' +
            'Usamos cookies de análise para entender o uso do app e melhorar sua experiência. ' +
            '<a href="privacidade.html">Saiba mais</a>.' +
            '</p>' +
            '<div class="cookie-consent-actions">' +
            '<button type="button" class="btn text-btn" id="cookie-consent-recusar">Recusar</button>' +
            '<button type="button" class="btn primary-btn" id="cookie-consent-aceitar">Aceitar</button>' +
            '</div>';
        document.body.appendChild(banner);

        document.getElementById('cookie-consent-aceitar').addEventListener('click', function () {
            salvarConsentimento('aceito');
            carregarGoogleAnalytics();
            esconderBanner();
        });
        document.getElementById('cookie-consent-recusar').addEventListener('click', function () {
            salvarConsentimento('recusado');
            esconderBanner();
        });
    }

    document.addEventListener('DOMContentLoaded', function () {
        var consentimento = obterConsentimento();
        if (consentimento === 'aceito') {
            carregarGoogleAnalytics();
        } else if (consentimento !== 'recusado') {
            mostrarBanner();
        }
    });
})();
