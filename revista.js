
/* =============================================================
   REVISTA — o movimento
   -------------------------------------------------------------
   O scroll não pula de página: ele vira um progresso contínuo
   (0 = capa fechada, N = revista toda virada) e cada folha gira
   a fatia dele que lhe cabe. Dá pra parar no meio de uma virada.
   Entre o scroll e o desenho tem a mesma mola do menu, pra que
   um giro brusco da roda não chegue picotado na folha.

   O que faz parecer papel e não uma placa girando:
     · a folha se DOBRA ao virar — o JS a fatia em tiras
       articuladas e curva cada uma um tanto (só enquanto vira);
     · as duas PILHAS trocam de tamanho conforme você avança;
     · a folha em movimento joga SOMBRA na página de baixo;
     · a revista fica aberta em V, não plana na mesa;
     · cada tira pega uma quantidade de LUZ conforme o ângulo.
   Se a máquina não der conta, a curvatura se desliga sozinha e
   sobra a virada chapada, que continua correta.
   ============================================================= */

(() => {
    'use strict';

    const CFG = {
        k: 300,        // rigidez da mola que persegue o scroll
        c: 34,         // amortecimento (ζ ≈ 0.98: encosta sem quicar)
        curva: 0.4,    // 0 = giro linear no scroll, 1 = bem embalado
        levanta: 18,   // px que a folha sobe no meio da virada
        folga: 0.35,   // de folha, de scroll antes da 1ª virada
        sobra: 0.25,   // de folha, de scroll depois da última

        tiras: 8,      // em quantas dobras a folha é fatiada ao virar
        curvatura: 34, // graus somados de dobra no auge da virada
        abre: 8,       // graus de "V" da revista aberta
        espessura: 1.7,// px de pilha por folha
        luzAng: 18,    // de onde vem a luz, em graus
        sombra: .5     // quanto a tira mais de lado escurece
    };

    const sec = document.querySelector('.revista');
    const livro = document.querySelector('.livro');
    const folhas = [...document.querySelectorAll('.folha')];
    const elPag = document.querySelector('.hud__pag');
    const elBar = document.querySelector('.hud__trilho i');
    const hud = document.querySelector('.hud');

    if (!sec || !livro || !folhas.length) return;

    const N = folhas.length;
    const K = CFG.tiras;
    const RAD = Math.PI / 180;
    const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
    document.documentElement.classList.add('js');

    /* ---------------------------------------------------------
       Cabeçalhos que não podem cortar
       A largura de uma palavra depende da fonte que o navegador
       conseguiu carregar; então em vez de torcer, mede e encolhe.
       --------------------------------------------------------- */
    const mastheads = [...document.querySelectorAll('.titulo--gigante')];

    function caber() {
        for (const el of mastheads) {
            el.style.fontSize = '';
            const base = parseFloat(getComputedStyle(el).fontSize);
            const r = el.clientWidth / el.scrollWidth;
            if (r < 1) el.style.fontSize = (base * r * 0.98).toFixed(2) + 'px';
        }
    }

    caber();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(caber);

    addEventListener('resize', caber, { passive: true });

    /* movimento reduzido: a revista vira uma pilha vertical legível,
       em vez de folhas presas em 3D que nunca vão girar */
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        sec.classList.add('is-lista');
        requestAnimationFrame(caber);          // remede já no novo tamanho
        return;
    }

    /* =========================================================
       PEÇAS QUE O HTML NÃO PRECISA CARREGAR
       Pilha da esquerda e as duas sombras de virada são
       maquinário, não conteúdo — então nascem aqui.
       ========================================================= */
    livro.style.setProperty('--k', K);

    const baseDir = livro.querySelector('.livro__base--dir');

    function nascer(cls, ondePor) {
        let el = livro.querySelector('.' + cls.split(' ').join('.'));
        if (!el) {
            el = document.createElement('div');
            el.className = cls;
            el.setAttribute('aria-hidden', 'true');
            livro.insertBefore(el, ondePor || livro.firstChild);
        }
        return el;
    }

    const baseEsq = nascer('livro__base livro__base--esq');
    const sombraD = nascer('livro__sombra livro__sombra--dir');
    const sombraE = nascer('livro__sombra livro__sombra--esq');
    const calhaD = nascer('livro__calha livro__calha--dir');
    const calhaE = nascer('livro__calha livro__calha--esq');

    /* =========================================================
       A DOBRA DA FOLHA
       Cada folha vira uma corrente de tiras encaixadas: a tira 1
       gira sobre a lombada, a 2 sobre a borda da 1, e assim por
       diante. Somando ângulos pequenos sai uma curva.
       Dentro de cada tira, uma janela recortada mostra a fatia
       certa de uma cópia da página inteira — por isso as unidades
       de container (cqh/cqw) continuam batendo com o original.
       ========================================================= */

    /* quanto cada dobra contribui: quase nada na lombada, o grosso
       na borda solta — é onde o papel realmente cede */
    const pesos = [];
    let somaPesos = 0;
    for (let i = 0; i < K; i++) {
        pesos[i] = Math.pow((i + 1) / K, 1.6);
        somaPesos += pesos[i];
    }
    for (let i = 0; i < K; i++) pesos[i] /= somaPesos;

    let semCurva = false;
    let sw = 0;

    /* a fatia precisa de uma largura em px de verdade: em % ela
       mudaria de significado dentro da janela recortada */
    function medirTira() {
        sw = (livro.clientWidth / 2) / K;
        livro.style.setProperty('--sw', sw.toFixed(3) + 'px');
    }
    medirTira();

    function montarCurva(f) {
        const faces = [...f.querySelectorAll(':scope > .face')];
        if (!faces.length) return null;

        const caixa = document.createElement('div');
        caixa.className = 'folha__curva';
        caixa.setAttribute('aria-hidden', 'true');

        const tiras = [];

        for (let i = 0; i < K; i++) {
            const tira = document.createElement('div');
            tira.className = 'tira';
            tira.style.setProperty('--i', i);

            for (const face of faces) {
                const verso = face.classList.contains('face--verso');
                const jan = document.createElement('div');
                jan.className = 'tira__jan tira__jan--' + (verso ? 'verso' : 'frente');
                /* de costas, a ordem das fatias inverte: a tira colada
                   na lombada é a última da página de trás */
                jan.style.setProperty('--o', verso ? (K - 1 - i) : i);

                const copia = face.cloneNode(true);
                copia.classList.add('tira__pag');
                copia.removeAttribute('id');
                copia.querySelectorAll('[id]').forEach(e => e.removeAttribute('id'));
                jan.appendChild(copia);
                tira.appendChild(jan);
            }

            const luz = document.createElement('i');
            luz.className = 'tira__luz';
            tira.appendChild(luz);

            caixa.appendChild(tira);
            tiras.push(tira);
        }

        f.appendChild(caixa);
        f._caixa = caixa;
        f._tiras = tiras;
        return tiras;
    }

    /* Quanta luz uma superfície nesse ângulo devolve pra câmera.
       O valor é RELATIVO à folha deitada na pilha: uma página
       parada é a referência e escurece zero. Em absoluto, a folha
       ganhava 14% de preto no instante em que começava a dobrar e
       perdia de novo ao pousar — dois saltos de opacidade que não
       têm nada a ver com virar página. */
    const luz = a => Math.abs(Math.cos((a - CFG.luzAng) * RAD));
    let luzRef = 1;
    const sombra = a => Math.max(0, 1 - luz(a) / luzRef) * CFG.sombra;

    function curvar(f, t, ang) {
        const tiras = f._tiras;
        const B = CFG.curvatura * Math.sin(Math.PI * t);

        /* caminha pela folha somando dobras: (x, z) é onde a tira
           começa, th é o quanto ela já saiu do plano da folha */
        let th = 0, x = 0, z = 0;

        for (let i = 0; i < K; i++) {
            const d = B * pesos[i];
            th += d;

            /* um vigésimo de pixel de desempate por tira: com a
               dobra quase reta todas caem no mesmo plano e o
               navegador sorteia quem pinta por cima, o que rende
               riscos verticais. Ordenadas, não há sorteio. */
            const tira = tiras[i];
            tira.style.transform =
                'translate3d(' + x.toFixed(2) + 'px,0,' + (z - i * 0.05).toFixed(2) + 'px)' +
                ' rotateY(' + th.toFixed(3) + 'deg)';

            /* a sombra é medida nas DUAS bordas e vira degradê: se
               fosse um valor só por tira, a folha saía facetada */
            const a0 = ang + th - d;
            const a1 = ang + th;
            tira.style.setProperty('--luz0', sombra(a0).toFixed(3));
            tira.style.setProperty('--luz1', sombra(a1).toFixed(3));

            /* que lado desta fatia está virado pra nós */
            tira.style.setProperty('--frente',
                Math.cos((a0 + a1) * 0.5 * RAD) > 0 ? 1 : 0);

            const r = th * RAD;
            x += sw * Math.cos(r);
            z -= sw * Math.sin(r);
        }
    }

    function largarCurva(f) {
        if (f._curvada) {
            f.classList.remove('is-curva');
            f._curvada = false;
        }
    }

    /* ---------------------------------------------------------
       Onde o scroll diz que a revista deveria estar
       --------------------------------------------------------- */
    function alvoDoScroll() {
        const percurso = sec.offsetHeight - innerHeight;
        if (percurso <= 0) return 0;
        const y = clamp(-sec.getBoundingClientRect().top, 0, percurso);
        const u = (y / percurso) * (N + CFG.folga + CFG.sobra) - CFG.folga;
        return clamp(u, 0, N);
    }

    /* ---------------------------------------------------------
       Mola, integrada com dt real (Euler semi-implícito)
       --------------------------------------------------------- */
    const mola = { x: 0, v: 0 };
    let alvo = 0, rafOn = false, tAnt = 0;

    /* um empurrãozinho no começo e no fim de cada virada faz a folha
       cair como papel em vez de acompanhar a roda ponto a ponto */
    const embalar = t => t + (t * t * (3 - 2 * t) - t) * CFG.curva;

    function desenhar() {
        const p = mola.x;
        const esp = CFG.espessura;

        /* a revista só fica aberta em V no meio do caminho: fechada
           na capa e fechada na contracapa ela volta a ser plana */
        const abre = embalar(clamp(p, 0, 1));
        const fecha = embalar(clamp(N - p, 0, 1));
        const V = CFG.abre * Math.min(abre, fecha);

        /* a folha parada já está inclinada no V: é essa a luz que
           conta como "sem sombra" */
        luzRef = Math.max(luz(-V), 0.001);

        let tVira = 0, iVira = -1;

        for (let i = 0; i < N; i++) {
            const f = folhas[i];
            const t = clamp(p - i, 0, 1);
            /* quase deitada a folha não dobra: a curvatura seria de
               dois graus e as oito tiras ficariam coplanares, brigando
               pixel a pixel. Nessa faixa vale mais a página inteira. */
            const virando = t > 0.05 && t < 0.95;

            if (virando) { tVira = t; iVira = i; }

            /* o V da revista muda sem que o t da folha mude: uma folha
               parada na pilha também precisa acompanhar a abertura,
               senão fica deitada enquanto o resto levanta */
            const parada = f._t !== undefined && Math.abs(f._t - t) < 0.0004
                && f._v !== undefined && Math.abs(f._v - V) < 0.01;
            if (parada) continue;
            f._t = t;
            f._v = V;

            const g = embalar(t);
            /* parada, a folha não deita: fica no ângulo do V */
            const ang = -(V + (180 - 2 * V) * g);

            /* sai de cima da pilha da direita e chega em cima da
               esquerda — é isso que faz as duas pilhas trocarem */
            const zPilha = (N - i) * esp * (1 - t) + (i + 1) * esp * t;
            const z = zPilha + Math.sin(Math.PI * t) * CFG.levanta;

            f.style.setProperty('--t', t.toFixed(4));
            f.style.transform =
                'translateZ(' + z.toFixed(2) + 'px) rotateY(' + ang.toFixed(2) + 'deg)';

            /* a folha em movimento tem que estar por cima das duas
               pilhas; parada, ela volta pra ordem do maço */
            f.style.zIndex = virando ? N + 10 : (t < 0.5 ? N - i : i);

            if (virando && !semCurva) {
                if (!f._tiras) montarCurva(f);
                if (f._tiras) {
                    if (!f._curvada) { f.classList.add('is-curva'); f._curvada = true; }
                    curvar(f, t, ang);
                }
            } else {
                largarCurva(f);
            }
        }

        /* ---- pilhas: a da direita murcha, a da esquerda engorda ---- */
        livro.style.setProperty('--esp-dir', (2 + (N - p) * esp).toFixed(2) + 'px');
        livro.style.setProperty('--esp-esq', (2 + p * esp).toFixed(2) + 'px');
        /* pilha só existe depois que a folha POUSA. E ela não entra
           em fade: aparece e some no exato momento em que a página
           de cima a cobre por inteiro — assim ninguém vê a troca. */
        livro.style.setProperty('--pilha-esq', p >= 1 ? 1 : 0);
        livro.style.setProperty('--pilha-dir', p <= N - 1 ? 1 : 0);

        if (baseDir) baseDir.style.transform =
            'translateZ(-3px) rotateY(' + (-V).toFixed(2) + 'deg)';
        baseEsq.style.transform =
            'translateZ(-3px) rotateY(' + V.toFixed(2) + 'deg)';

        /* Onde ficam a calha e a sombra, no eixo Z.
           Tem que ser à FRENTE da página visível daquele lado —
           atrás e elas somem, e um vinco que aparece de um lado só
           é pior que vinco nenhum. Contas com ceil/floor acertavam
           a página exata mas davam saltos de 1,7px a cada virada,
           e o salto se via. Estas duas passam de raspão à frente e
           andam junto com o scroll, sem degrau. */
        const posD = 'translateZ(' + ((N - p) * esp + 0.6).toFixed(2) +
            'px) rotateY(' + (-V).toFixed(2) + 'deg)';
        const posE = 'translateZ(' + (p * esp + 0.6).toFixed(2) +
            'px) rotateY(' + V.toFixed(2) + 'deg)';

        /* ---- vinco da lombada, dos dois lados ---- */
        calhaD.style.transform = posD;
        calhaE.style.transform = posE;

        /* ---- sombra da folha em movimento na página de baixo ----
           Ela nasce e morre com a folha encostada: deitada não há
           sombra (o papel está rente), em pé também não (a folha
           está de perfil e não tapa nada). O escuro é no meio de
           cada meia virada — por isso o seno de volta inteira, que
           passa por zero nas duas pontas e no meio.
           A largura é a projeção da folha: quanto dela ainda paira
           sobre aquele lado. Sai pelo scaleX, que encolhe a partir
           da lombada em vez de recortar a chapa no meio. */
        const som = (lado, s, larg, pos) => {
            lado.style.setProperty('--s', s.toFixed(3));
            lado.style.transform = pos + ' scaleX(' + Math.max(larg, .001).toFixed(4) + ')';
        };

        const proj = iVira < 0 ? 0 : Math.abs(Math.cos(
            (V + (180 - 2 * V) * embalar(tVira)) * RAD));

        som(sombraD,
            (iVira < 0 || tVira >= .5) ? 0 : .34 * Math.sin(2 * Math.PI * tVira),
            proj, posD);
        som(sombraE,
            (iVira < 0 || tVira <= .5) ? 0 : .34 * Math.sin(2 * Math.PI * (tVira - .5)),
            proj, posE);

        /* fechada, a revista é só a capa: desloca pra que a capa fique
           no meio da tela, e abre pro centro conforme vira a 1ª folha */
        livro.style.transform = 'translateX(' + (-25 * (1 - abre)).toFixed(2) + '%)rotate(5deg)';
        livro.style.setProperty('--abertura', Math.min(abre, fecha).toFixed(3));

        if (elBar) elBar.style.width = (p / N * 100).toFixed(2) + '%';
        if (elPag) {
            const n = Math.round(p);
            elPag.textContent = n === 0 ? 'Capa'
                : n >= N ? 'Fim'
                    : 'Pág ' + String(n * 2).padStart(2, '0') + '–' + String(n * 2 + 1).padStart(2, '0');
        }
        if (hud) hud.style.setProperty('--dica', p > 0.15 ? 0 : 1);

        return iVira >= 0;
    }

    /* ---------------------------------------------------------
       Se a máquina não der conta da dobra, ela cai fora sozinha.
       Conta o dt CRU, não o que a mola usa: aquele vem limitado a
       32ms pra a física não explodir num tranco, e comparar com o
       teto seria acusar a máquina de lenta em todo soluço.
       As primeiras voltas não contam — montar as tiras custa uma
       vez só, e essa não é a conta que interessa.
       --------------------------------------------------------- */
    let lentos = 0, aquecendo = 40;

    function pesado(dt, curvando) {
        if (semCurva || !curvando) return;
        if (aquecendo > 0) { aquecendo--; return; }

        if (dt > 0.045) lentos += 1;            // abaixo de ~22fps
        else if (dt < 0.022) lentos = Math.max(0, lentos - 2);

        if (lentos > 90) {
            semCurva = true;
            for (const f of folhas) {
                largarCurva(f);
                if (f._caixa) { f._caixa.remove(); f._caixa = null; f._tiras = null; }
            }
        }
    }

    function loop(agora) {
        const bruto = (agora - tAnt) / 1000;
        const dt = clamp(bruto, 0.001, 0.032);
        tAnt = agora;

        mola.v += (-CFG.k * (mola.x - alvo) - CFG.c * mola.v) * dt;
        mola.x += mola.v * dt;

        pesado(bruto, desenhar());

        if (Math.abs(mola.x - alvo) < 0.0006 && Math.abs(mola.v) < 0.004) {
            mola.x = alvo; mola.v = 0;
            desenhar();
            rafOn = false;
            return;
        }
        requestAnimationFrame(loop);
    }

    function acordar() {
        if (rafOn) return;
        rafOn = true;
        tAnt = performance.now();
        requestAnimationFrame(loop);
    }

    /* ---------------------------------------------------------
       Ganchos
       --------------------------------------------------------- */
    let pendente = false;

    function medir() {
        if (pendente) return;
        pendente = true;
        requestAnimationFrame(() => {
            pendente = false;
            alvo = alvoDoScroll();
            acordar();
        });
    }

    addEventListener('scroll', medir, { passive: true });
    addEventListener('resize', () => {
        medirTira();
        folhas.forEach(f => { f._t = f._v = undefined; });   // força o redesenho
        medir();
    }, { passive: true });

    /* posição de partida, sem transição desde o nada */
    alvo = mola.x = alvoDoScroll();
    desenhar();
    acordar();
})();
