// Integração com o app nativo (Capacitor). Não faz nada quando o site roda em um navegador comum.
(function () {
    if (typeof Capacitor === 'undefined' || !Capacitor.isNativePlatform || !Capacitor.isNativePlatform()) {
        return;
    }

    document.documentElement.classList.add('is-native-app');

    var Plugins = Capacitor.Plugins || {};
    var notificacoesLocais = Plugins.LocalNotifications;
    var temNotificacoesLocais = !!notificacoesLocais && typeof Capacitor.isPluginAvailable === 'function' && Capacitor.isPluginAvailable('LocalNotifications');
    if (temNotificacoesLocais) {
        window.LembretesNativos = {
            disponivel: true,
            permitido: async function () {
                try { return (await notificacoesLocais.checkPermissions()).display === 'granted'; }
                catch (e) { return false; }
            },
            pedirPermissao: async function () {
                try { return (await notificacoesLocais.requestPermissions()).display === 'granted'; }
                catch (e) { return false; }
            },
            agendar: async function (lembretes) {
                try {
                    if (lembretes.length) await notificacoesLocais.schedule({ notifications: lembretes.map(function (lembrete) {
                        return { id: lembrete.id, title: lembrete.titulo, body: lembrete.texto, schedule: { at: new Date(lembrete.quando) }, isExactNotification: false, extra: { churrasdoraLembrete: true } };
                    }) });
                    return true;
                } catch (e) { return false; }
            },
            cancelar: async function (ids) {
                try {
                    if (!ids) ids = (await notificacoesLocais.getPending()).notifications.filter(function (n) { return n.extra?.churrasdoraLembrete === true; }).map(function (n) { return n.id; });
                    if (ids.length) await notificacoesLocais.cancel({ notifications: ids.map(function (id) { return { id: id }; }) });
                    return true;
                } catch (e) { return false; }
            }
        };
        if (Plugins.App) Plugins.App.addListener('appStateChange', function (estado) {
            if (estado.isActive) window.dispatchEvent(new Event('churras-app-ativo'));
        });
    }

    // Push pelo Firebase: só no Android, e só nas versões do app que já trazem o plugin.
    var push = Plugins.PushNotifications;
    // AvisosDisponiveis só é registrado pelo app com o Firebase configurado: sem ele, push.register() fecha o app.
    if (push && Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('PushNotifications') && Capacitor.isPluginAvailable('AvisosDisponiveis')) {
        var avisarApp = function (nome, detalhe) { window.dispatchEvent(new CustomEvent(nome, { detail: detalhe })); };
        push.addListener('pushNotificationActionPerformed', function (acao) { avisarApp('churras-aviso-aberto', acao.notification?.data); });
        push.addListener('pushNotificationReceived', function () { avisarApp('churras-aviso-recebido'); });
        window.AvisosNativos = {
            disponivel: true,
            // Devolve o token do aparelho, ou null sem permissão ou sem resposta do Firebase.
            ativar: async function (pedir) {
                var ouvintes = [];
                try {
                    var permissao = await (pedir ? push.requestPermissions() : push.checkPermissions());
                    if (permissao.receive !== 'granted') return null;
                    await push.createChannel({ id: 'convidados', name: 'Convidados', description: 'Respostas e pagamentos dos convidados', importance: 4 });
                    var resolver;
                    var token = new Promise(function (r) { resolver = r; });
                    ouvintes.push(await push.addListener('registration', function (t) { resolver(t.value); }));
                    ouvintes.push(await push.addListener('registrationError', function () { resolver(null); }));
                    setTimeout(function () { resolver(null); }, 20000);
                    await push.register();
                    return await token;
                } catch (e) { return null; }
                finally { ouvintes.forEach(function (o) { o.remove(); }); }
            }
        };
    }

    // O Capacitor acerta a cor dos ícones das barras do Android só ao abrir; se o tema do celular muda com o app
    // aberto, eles ficariam da cor do fundo.
    if (Plugins.SystemBars && window.matchMedia) {
        window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', function () {
            Plugins.SystemBars.setStyle({ style: 'DEFAULT' });
        });
    }

    // Botão físico "voltar" do Android: só sai do app (exitApp) na tela raiz.
    if (Plugins.App) {
        Plugins.App.addListener('backButton', function () {
            if (window.painelNotificacoesAberto && window.painelNotificacoesAberto()) {
                window.fecharPainelNotificacoes();
                return;
            }
            var modalAberto = document.querySelector('.modal.active');
            var estado = window.history.state;
            var temHistoricoDoApp = estado && typeof estado.idx === 'number';
            // O app registra cada tela no histórico: voltar fecha o pop-up ou volta uma tela; só na tela inicial sai.
            if (temHistoricoDoApp && (modalAberto || estado.idx > 1 || document.body.classList.contains('modo-visitante'))) {
                window.history.back();
                return;
            }

            if (modalAberto) {
                modalAberto.classList.remove('active');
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

    // Salva um arquivo gerado no app (ex: a imagem do "Exportar Evento") direto na
    // galeria do dispositivo, num álbum próprio do app. Necessário porque <a download>
    // não dispara download nenhum dentro da WebView do Android, mesmo com blob:/data: URI.
    // Usado por app.js (ver baixarImagemExportacao) apenas quando essa função existe.
    if (Plugins.Media) {
        var NOME_ALBUM = 'Churrasdora';
        var obterOuCriarAlbum = function () {
            return Plugins.Media.getAlbums().then(function (resposta) {
                var albuns = (resposta && resposta.albums) || [];
                var existente = albuns.filter(function (a) { return a.name === NOME_ALBUM; })[0];
                if (existente) return existente.identifier;

                return Plugins.Media.createAlbum({ name: NOME_ALBUM })
                    .then(function () { return Plugins.Media.getAlbums(); })
                    .then(function (resposta2) {
                        var albuns2 = (resposta2 && resposta2.albums) || [];
                        var criado = albuns2.filter(function (a) { return a.name === NOME_ALBUM; })[0];
                        return criado ? criado.identifier : undefined;
                    });
            });
        };

        window.salvarArquivoNativo = function (nomeArquivo, dataUrl) {
            var nomeSemExtensao = nomeArquivo.replace(/\.[^.]+$/, '');
            return obterOuCriarAlbum().then(function (albumIdentifier) {
                return Plugins.Media.savePhoto({
                    path: dataUrl,
                    albumIdentifier: albumIdentifier,
                    fileName: nomeSemExtensao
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
                    document.documentElement.classList.add('sem-rede');
                }
            } else if (banner) {
                banner.remove();
                banner = null;
                document.documentElement.classList.remove('sem-rede');
            }
        };
        Plugins.Network.getStatus().then(function (status) {
            mostrarBannerOffline(status.connected);
        });
        Plugins.Network.addListener('networkStatusChange', function (status) {
            mostrarBannerOffline(status.connected);
        });
    }

    // Login nativo com Google -- dentro do WebView do app o script do site (Google
    // Identity Services) nunca funciona, o Google bloqueia OAuth em WebView de propósito. Usa o
    // SDK nativo (Credential Manager) via plugin, pedindo o ID token com o MESMO Client ID "Web"
    // já usado pelo login do site (Google exige isso -- o audience do token tem que ser o client
    // "Web", não o "Android"; o client "Android" só serve pro Google reconhecer o app pelo
    // pacote+SHA-1, nunca é usado direto no código). app.js chama window.loginComGoogleNativo()
    // e trata o resultado igual ao login do site (handleGoogleCredentialResponse).
    if (Plugins.SocialLogin) {
        var GOOGLE_WEB_CLIENT_ID = '869056646769-predukbi8n05t6dh002puairu8nl2b42.apps.googleusercontent.com';
        var socialLoginPronto = Plugins.SocialLogin.initialize({
            google: { webClientId: GOOGLE_WEB_CLIENT_ID }
        });

        window.loginComGoogleNativo = function () {
            return socialLoginPronto
                .then(function () {
                    return Plugins.SocialLogin.login({ provider: 'google', options: { scopes: ['email', 'profile'] } });
                })
                .then(function (resultado) {
                    var idToken = resultado && resultado.result && resultado.result.idToken;
                    if (!idToken) throw new Error('Google não retornou um token válido.');
                    return idToken;
                });
        };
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
