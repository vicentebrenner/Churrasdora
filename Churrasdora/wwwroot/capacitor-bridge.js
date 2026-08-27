// Integração com o app nativo (Capacitor). Não faz nada quando o site roda em um navegador comum.
(function () {
    if (typeof Capacitor === 'undefined' || !Capacitor.isNativePlatform || !Capacitor.isNativePlatform()) {
        return;
    }

    document.documentElement.classList.add('is-native-app');

    var Plugins = Capacitor.Plugins || {};

    // Botão físico "voltar" (Android): fecha modal/drawer abertos, volta de admin.html
    // para index.html, ou sai do app apenas na tela raiz.
    if (Plugins.App) {
        Plugins.App.addListener('backButton', function () {
            var modalAberto = document.querySelector('.modal.active');
            if (modalAberto) {
                modalAberto.classList.remove('active');
                return;
            }

            var drawer = document.getElementById('nav-drawer');
            if (drawer && drawer.classList.contains('open') && typeof toggleDrawer === 'function') {
                toggleDrawer();
                return;
            }

            if (/admin\.html$/.test(window.location.pathname)) {
                window.location.href = 'index.html';
                return;
            }

            Plugins.App.exitApp();
        });
    }

    // Links externos (ex.: compartilhar no WhatsApp) devem abrir no navegador do
    // sistema, não dentro do WebView do app, que bloqueia navegação para outros domínios.
    if (Plugins.Browser) {
        var originalOpen = window.open;
        window.open = function (url, target, features) {
            // Só http(s) é permitido — qualquer outro esquema (javascript:, intent:, data:, etc.)
            // é bloqueado em vez de repassado ao WebView nativo (defesa em profundidade).
            if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) {
                return null;
            }
            if (url.indexOf(window.location.hostname) === -1) {
                Plugins.Browser.open({ url: url });
                return null;
            }
            return originalOpen.call(window, url, target, features);
        };
    }

    // Salva um arquivo gerado no app (ex: a imagem do "Exportar Evento") no dispositivo,
    // abrindo o menu nativo de compartilhar/salvar. Necessário porque <a download> não
    // dispara download nenhum dentro da WebView do Android, mesmo com blob:/data: URI.
    // Usado por app.js (ver baixarImagemExportacao) apenas quando essa função existe.
    if (Plugins.Filesystem && Plugins.Share) {
        window.salvarArquivoNativo = function (nomeArquivo, dataUrl) {
            var base64 = dataUrl.substring(dataUrl.indexOf(',') + 1);
            // O FileProvider nativo (res/xml/file_paths.xml) só expõe a subpasta "shared/"
            // dentro do cache — escrever na raiz do cache faz o Share falhar com
            // "Failed to find configured root that contains ...".
            return Plugins.Filesystem.writeFile({
                path: 'shared/' + nomeArquivo,
                data: base64,
                directory: 'CACHE',
                recursive: true
            }).then(function (resultado) {
                return Plugins.Share.share({
                    title: nomeArquivo,
                    url: resultado.uri,
                    dialogTitle: 'Salvar imagem'
                });
            });
        };
    }

    // Aviso de "sem conexão" nativo, já que o app depende do site em produção
    // (não funciona totalmente offline).
    if (Plugins.Network) {
        var banner = null;
        var mostrarBannerOffline = function (conectado) {
            if (!conectado) {
                if (!banner) {
                    banner = document.createElement('div');
                    banner.id = 'native-offline-banner';
                    banner.textContent = 'Sem conexão com a internet';
                    banner.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:99999;' +
                        'background:#CF6679;color:#161211;text-align:center;padding:8px 12px;' +
                        'font-weight:600;font-size:14px;font-family:sans-serif;' +
                        'padding-top:calc(8px + env(safe-area-inset-top));';
                    document.body.appendChild(banner);
                }
            } else if (banner) {
                banner.remove();
                banner = null;
            }
        };
        Plugins.Network.getStatus().then(function (status) {
            mostrarBannerOffline(status.connected);
        });
        Plugins.Network.addListener('networkStatusChange', function (status) {
            mostrarBannerOffline(status.connected);
        });
    }

    // Esconde a splash screen assim que a página termina de carregar
    // (launchAutoHide fica desligado no config para cobrir o cold start do
    // plano gratuito do Render, que pode levar até ~1 min na primeira requisição).
    // O timeout de segurança evita que a splash fique presa para sempre caso
    // o carregamento falhe por completo.
    if (Plugins.SplashScreen) {
        var splashEscondida = false;
        var esconderSplash = function () {
            if (splashEscondida) return;
            splashEscondida = true;
            Plugins.SplashScreen.hide();
        };
        window.addEventListener('load', esconderSplash);
        setTimeout(esconderSplash, 70000);
    }
})();
