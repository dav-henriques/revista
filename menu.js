/* =============================================================
   PORTFÓLIO — menu lateral (comportamento)
   -------------------------------------------------------------
   O painel não é animado por keyframes: ele é simulado.
   Uma mola amortecida integrada frame a frame governa a posição,
   e dela saem de graça o motion blur, a inclinação de arrasto e
   a espiada de proximidade. Como é simulação e não animação,
   interromper no meio nunca dá tranco: muda-se o alvo e a mola
   continua da posição e da velocidade em que estava.
   Os diais estão no CFG logo abaixo.
   ============================================================= */

(() => {
    'use strict';

    const CFG = {
        /* mola do painel — k é a rigidez, c o amortecimento.
           ζ = c / (2·√k): abaixo de 1 ele passa um tico do ponto
           e volta; em 1 ele encosta sem passar. */
        k: 150,     // entrando
        c: 19,      // ζ ≈ 0.78: encosta passando um fio do ponto
        kSai: 200,  // saindo, um pouco mais decidido — senão o recuo
        cSai: 22,   // vira hesitação em vez de impulso

        /* mola da inclinação: mais solta, pra ter uma flutuada */
        kTilt: 90,
        cTilt: 15.5,

        tiltMax:  6,     // graus máximos de inclinação (0 desliga)
        popZ:     12,    // px que o painel salta na direção do cursor

        espiada:  13,    // px que ele assoma quando o mouse se aproxima
        alcance:  130,   // px de distância em que a espiada começa

        arrasto:  5,     // graus de inclinação por arrasto do movimento
        estica:   0.03,  // quanto ele se estica no sentido da corrida
        blurMax:  16,    // px de motion blur no pico da velocidade

        recuo:    30,    // alvo do recuo antes de ir embora
        recuoMs:  75,    // por quanto tempo segura esse recuo
        graca:    70     // ms de tolerância antes de fechar
    };

    const root  = document.documentElement;
    const wrap  = document.querySelector('.sidemenuhover');
    const panel = document.querySelector('.sidemenu');
    const tilt  = document.querySelector('.sidemenu__tilt');
    const blur  = document.getElementById('mblur-b');

    if (!wrap || !panel || !tilt) return;
    root.classList.add('js');

    const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fino  = matchMedia('(hover: hover) and (pointer: fine)').matches;
    const num   = v => parseFloat(getComputedStyle(root).getPropertyValue(v)) || 0;

    const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

    /* posição fechada, em px (negativa): o painel inteiro menos a beirada */
    let FECHADO = 0;
    const medir = () => { FECHADO = -(wrap.offsetWidth - num('--beirada')); };
    medir();
    addEventListener('resize', medir, { passive: true });

    /* ---------------------------------------------------------
       Uma mola, integrada por Euler semi-implícito. dt em segundos.
       --------------------------------------------------------- */
    const mola = (x0 = 0) => ({ x: x0, v: 0 });

    function integrar(s, alvo, k, c, dt) {
        s.v += (-k * (s.x - alvo) - c * s.v) * dt;
        s.x += s.v * dt;
    }

    const px  = mola(FECHADO);          // posição horizontal do painel
    const rx  = mola(0), ry = mola(0);  // inclinação
    const pz  = mola(0);                // salto na direção do cursor

    let alvoX = FECHADO, alvoRx = 0, alvoRy = 0, alvoZ = 0;

    /* ---------------------------------------------------------
       Abre / fecha — não param nem reiniciam nada, só movem o alvo
       --------------------------------------------------------- */
    let aberto = false, timerFecha = null, proximidade = 0, ateRecuo = 0;

    function abrir() {
        clearTimeout(timerFecha);
        if (aberto) return;
        aberto = true;
        ateRecuo = 0;
        wrap.classList.add('is-open');
        panel.setAttribute('aria-expanded', 'true');
        acordar();
    }

    function fechar() {
        if (!aberto) return;
        aberto = false;
        proximidade = 0;
        wrap.classList.remove('is-open');
        panel.setAttribute('aria-expanded', 'false');

        /* a saída não é a entrada de trás pra frente: por um instante
           o alvo vai pra frente, então ele toma impulso antes de ir
           embora. Quem desenha esse recuo é a própria mola, e por
           isso ele nunca parece colado por cima. */
        if (!calmo) ateRecuo = performance.now() + CFG.recuoMs;

        alvoRx = alvoRy = alvoZ = 0;
        acordar();
    }

    const fecharComGraca = () => {
        clearTimeout(timerFecha);
        timerFecha = setTimeout(fechar, CFG.graca);
    };

    /* ---------------------------------------------------------
       A zona quente é a pegada do painel AGORA na tela — ela cresce
       junto com ele, então não existe ponto morto no meio do caminho.
       --------------------------------------------------------- */
    function dentro(x, y) {
        const r = wrap.getBoundingClientRect();
        const m = 14;
        if (y < r.top - m || y > r.bottom + m || x < r.left - m) return false;
        return x <= r.left + r.width + px.x + m;
    }

    /* o quanto o mouse está perto da beirada, de 0 a 1 */
    function espiar(x, y) {
        const r = wrap.getBoundingClientRect();
        if (y < r.top - 40 || y > r.bottom + 40) return 0;
        const borda = r.left + r.width + px.x;      // beirada visível agora
        const d = x - borda;
        return d <= 0 ? 1 : clamp(1 - d / CFG.alcance, 0, 1);
    }

    /* ---------------------------------------------------------
       Loop
       --------------------------------------------------------- */
    let rafOn = false, tAnt = 0, comBlur = false;

    function loop(agora) {
        const dt = clamp((agora - tAnt) / 1000, 0.001, 0.032);
        tAnt = agora;

        alvoX = aberto ? 0
              : agora < ateRecuo ? CFG.recuo
              : FECHADO + proximidade * CFG.espiada;

        integrar(px, alvoX, aberto ? CFG.k : CFG.kSai, aberto ? CFG.c : CFG.cSai, dt);
        integrar(rx, alvoRx, CFG.kTilt, CFG.cTilt, dt);
        integrar(ry, alvoRy, CFG.kTilt, CFG.cTilt, dt);
        integrar(pz, alvoZ, CFG.kTilt, CFG.cTilt, dt);

        /* tudo que segue é derivado da velocidade da mola */
        const v = px.v;
        const arrasto = clamp(v * 0.0038, -CFG.arrasto, CFG.arrasto);
        const estica  = 1 + clamp(Math.abs(v) / 30000, 0, CFG.estica);
        const desfoco = Math.min(CFG.blurMax, Math.abs(v) / 90);

        panel.style.transform =
            `translate3d(${px.x.toFixed(2)}px,0,0)` +
            ` rotateY(${(-arrasto).toFixed(3)}deg) scaleX(${estica.toFixed(4)})`;

        tilt.style.transform =
            `translate3d(0,0,${pz.x.toFixed(2)}px)` +
            ` rotateX(${rx.x.toFixed(3)}deg) rotateY(${ry.x.toFixed(3)}deg)`;

        if (blur) {
            if (desfoco > 0.4) {
                if (!comBlur) { panel.classList.add('is-blur'); comBlur = true; }
                blur.setAttribute('stdDeviation', desfoco.toFixed(2) + ' 0');
            } else if (comBlur) {
                panel.classList.remove('is-blur');
                blur.setAttribute('stdDeviation', '0 0');
                comBlur = false;
            }
        }

        /* dorme só quando tudo assentou de verdade */
        const quieto =
            Math.abs(px.x - alvoX) < 0.15 && Math.abs(px.v) < 2 &&
            Math.abs(rx.x - alvoRx) < 0.02 && Math.abs(ry.x - alvoRy) < 0.02 &&
            Math.abs(pz.x - alvoZ) < 0.05;

        if (quieto && !aberto && agora >= ateRecuo) { rafOn = false; return; }
        requestAnimationFrame(loop);
    }

    function acordar() {
        if (calmo || rafOn) return;
        rafOn = true;
        tAnt = performance.now();
        requestAnimationFrame(loop);
    }

    /* ---------------------------------------------------------
       Movimento do mouse (estrangulado por frame)
       --------------------------------------------------------- */
    let pendente = false;
    const mouse = { x: 0, y: 0 };

    addEventListener('pointermove', e => {
        if (e.pointerType !== 'mouse' || calmo) return;
        mouse.x = e.clientX; mouse.y = e.clientY;
        if (pendente) return;
        pendente = true;

        requestAnimationFrame(() => {
            pendente = false;
            const { x, y } = mouse;

            if (dentro(x, y)) {
                clearTimeout(timerFecha);
                proximidade = 1;
                if (!aberto) abrir();

                if (CFG.tiltMax) {
                    const r = wrap.getBoundingClientRect();
                    const ux = clamp((x - r.left) / r.width, -.2, 1.2);
                    const uy = clamp((y - r.top) / r.height, -.2, 1.2);
                    alvoRy =  (ux - .5) * 2 * CFG.tiltMax;
                    alvoRx = -(uy - .5) * 2 * CFG.tiltMax;
                    alvoZ  = CFG.popZ;
                }
                acordar();
            } else if (aberto) {
                fecharComGraca();
            } else {
                /* fechado: o painel assoma conforme o mouse chega perto */
                const p = espiar(x, y);
                if (p !== proximidade) { proximidade = p; acordar(); }
            }
        });
    }, { passive: true });

    /* Toque e teclado. No mouse quem manda é a proximidade — se o
       clique também alternasse, ele fecharia e o pointermove
       reabriria no frame seguinte. */
    panel.addEventListener('click', () => {
        if (fino) return;
        aberto ? fechar() : abrir();
    });

    /* Chegar pelo Tab já abre. Por isso Enter e Espaço só garantem
       aberto em vez de alternar: se alternassem, quem tabulasse pra cá
       e apertasse Enter fecharia o menu que o próprio foco abriu.
       Quem fecha é o Esc, ou sair daqui com o Tab. */
    panel.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(); }
        if (e.key === 'Escape') { fechar(); }
    });

    panel.addEventListener('focus', () => { if (panel.matches(':focus-visible')) abrir(); });
    panel.addEventListener('blur', fechar);

    document.addEventListener('pointerdown', e => {
        if (!fino && aberto && !panel.contains(e.target)) fechar();
    }, { passive: true });

    document.addEventListener('pointerleave', () => {
        proximidade = 0;
        aberto ? fecharComGraca() : acordar();
    });

    addEventListener('blur', fechar);

    /* posição inicial, antes do primeiro frame */
    if (!calmo) panel.style.transform = `translate3d(${FECHADO}px,0,0)`;
})();
