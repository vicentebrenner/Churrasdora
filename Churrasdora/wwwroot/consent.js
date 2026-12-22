// Google Analytics roda por padrão em todas as páginas, com base no legítimo
// interesse (LGPD art. 7º, IX) já divulgado na Política de Privacidade — a
// menos que o usuário tenha recusado antes. O controle de aceitar/recusar só
// aparece na própria página da Política de Privacidade (não atravanca o app).
(function () {
    var GA_ID = 'G-JPRJ4FZFPM';
    var CHAVE_CONSENTIMENTO = 'churrasdora_cookie_consent';
    var exibirControleNestaPagina = /\/privacidade\.html$/.test(location.pathname);

    function carregarGoogleAnalytics() {
        if (window.__gaCarregado) return;
        window.__gaCarregado = true;

        // Só no primeiro uso da página (ou após 8 s): o script de 176 KB não disputa a CPU com o carregamento do app.
        var eventos = ['pointerdown', 'keydown', 'scroll'];
        var injetado = false;
        var injetarScript = function () {
            if (injetado) return;
            injetado = true;
            eventos.forEach(function (evento) { window.removeEventListener(evento, injetarScript, true); });
            var script = document.createElement('script');
            script.async = true;
            script.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
            document.head.appendChild(script);
        };
        eventos.forEach(function (evento) { window.addEventListener(evento, injetarScript, { capture: true, passive: true }); });
        setTimeout(injetarScript, 8000);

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
        esconderBanner();

        var banner = document.createElement('div');
        banner.id = 'cookie-consent-banner';
        banner.className = 'cookie-consent-banner';
        banner.setAttribute('role', 'dialog');
        banner.setAttribute('aria-label', 'Preferências de cookies');
        banner.innerHTML =
            '<p class="cookie-consent-text">' +
            'Usamos cookies de análise (Google Analytics) para entender o uso do app e melhorar sua experiência.' +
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

    // Chamado pelo link "Gerenciar preferências de cookies" na Política de
    // Privacidade, pra quem já escolheu antes e quer mudar de ideia depois.
    window.abrirPreferenciasCookies = mostrarBanner;

    document.addEventListener('DOMContentLoaded', function () {
        var consentimento = obterConsentimento();
        if (consentimento !== 'recusado') {
            carregarGoogleAnalytics();
        }
        if (exibirControleNestaPagina && !consentimento) {
            mostrarBanner();
        }
    });
})();
