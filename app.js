
        // ── Welcome-screen buttons ───────────────────────────────────────────
        // Lives on as its own file so in-app WebViews (Telegram, Facebook,
        // Android WebView) that erase or skip large inline script blocks still
        // fetch and run this one. Wiring by id with a real listener means the
        // two buttons below cannot depend on script-generated markup chains.
        function setupWelcomeIntroChime() {
            const welcome = document.getElementById('view-welcome');
            if (!welcome) return;

            let played = false;
            let playbackStarted = false;
            let resumePending = false;
            let audioContext = null;
            let listenersBound = false;
            const storageKey = 'oddzone_intro_played_v2';

            function hasPlayed() {
                if (played) return true;
                try {
                    played = sessionStorage.getItem(storageKey) === '1';
                } catch (error) {
                    console.warn('[OddZone] Could not read the intro playback session flag:', error);
                }
                return played;
            }

            function markPlayed() {
                played = true;
                try {
                    sessionStorage.setItem(storageKey, '1');
                } catch (error) {
                    console.warn('[OddZone] Could not save the intro playback session flag:', error);
                }
            }

            function isMuted() {
                try {
                    return localStorage.getItem('oddzone-game-sound') === 'off';
                } catch (error) {
                    console.warn('[OddZone] Could not read the sound preference:', error);
                    return false;
                }
            }

            function welcomeIsVisible() {
                return !welcome.classList.contains('hidden') && welcome.getClientRects().length > 0;
            }

            function removeUnlockListeners() {
                if (!listenersBound) return;
                welcome.removeEventListener('pointerdown', unlockAndPlay);
                welcome.removeEventListener('touchstart', unlockAndPlay);
                welcome.removeEventListener('keydown', unlockAndPlay);
                listenersBound = false;
            }

            function playJingle(context) {
                if (playbackStarted || hasPlayed() || isMuted() || !welcomeIsVisible()) return;
                playbackStarted = true;
                removeUnlockListeners();
                markPlayed();

                const start = context.currentTime;
                const master = context.createGain();
                master.gain.setValueAtTime(0.0001, start);
                master.gain.exponentialRampToValueAtTime(0.2, start + 0.025);
                master.gain.exponentialRampToValueAtTime(0.0001, start + 1.8);
                master.connect(context.destination);

                [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
                    const noteStart = start + index * 0.16;
                    const noteEnd = start + 1.76;
                    const oscillator = context.createOscillator();
                    const envelope = context.createGain();
                    oscillator.type = 'triangle';
                    oscillator.frequency.setValueAtTime(frequency, noteStart);
                    envelope.gain.setValueAtTime(0.0001, noteStart);
                    envelope.gain.exponentialRampToValueAtTime(0.42, noteStart + 0.025);
                    envelope.gain.setValueAtTime(0.42, noteEnd - 0.12);
                    envelope.gain.exponentialRampToValueAtTime(0.0001, noteEnd);
                    oscillator.connect(envelope);
                    envelope.connect(master);
                    oscillator.start(noteStart);
                    oscillator.stop(noteEnd + 0.01);
                });
            }

            function resumeAndPlay(fromUserGesture = false) {
                if (playbackStarted || hasPlayed() || isMuted() || !welcomeIsVisible()) return;
                const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
                if (!AudioContextConstructor) return;

                try {
                    if (!audioContext) audioContext = new AudioContextConstructor();
                    if (audioContext.state === 'running') {
                        playJingle(audioContext);
                        return;
                    }
                    if ((resumePending && !fromUserGesture) || typeof audioContext.resume !== 'function') return;
                    resumePending = true;
                    audioContext.resume().then(() => {
                        resumePending = false;
                        if (audioContext.state === 'running') playJingle(audioContext);
                    }).catch(() => {
                        resumePending = false;
                    });
                } catch (error) {
                    resumePending = false;
                    console.warn('[OddZone] Could not start the intro chime:', error);
                }
            }

            function unlockAndPlay() {
                resumeAndPlay(true);
            }

            if (hasPlayed() || isMuted()) return;
            welcome.addEventListener('pointerdown', unlockAndPlay);
            welcome.addEventListener('touchstart', unlockAndPlay, { passive: true });
            welcome.addEventListener('keydown', unlockAndPlay);
            listenersBound = true;
            resumeAndPlay();
        }

        function wireWelcomeAuthButtons() {
            const buttons = [
                [document.getElementById('btn-start-playing'), 'signup'],
                [document.getElementById('btn-login-link'), 'login'],
            ];
            buttons.forEach(function (entry) {
                const button = entry[0];
                if (!button || button.dataset.authWired === '1') return;
                button.dataset.authWired = '1';
                button.addEventListener('click', function (event) {
                    event.preventDefault();
                    openWelcomeAuth(button.dataset.authMode || entry[1]);
                });
            });
        }

        // This file never executes before its own body is usable; the guard keeps
        // an unexpected host that loads it early from reading a missing element.
        setupWelcomeIntroChime();
        window.__wireWelcomeAuthButtons = wireWelcomeAuthButtons;
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', wireWelcomeAuthButtons);
        } else {
            wireWelcomeAuthButtons();
        }

        // Signals "the app script is executing" before anything heavy below can
        // throw. The companion check in index.html uses this to tell a blocked
        // app.js apart from a late runtime error.
        document.documentElement.dataset.oddzoneReady = '1';

        // Repo-relative asset resolver. This file is now the single owner of
        // `assetUrl`; <head> only publishes window.ODDZONE_ASSET_PREFIX.
        //
        // The binding is deliberately wrapped in a closure: a top-level
        // `const assetUrl` in a classic external script is a real global lexical
        // binding, so declaring the same name in another script element is a
        // parse-time SyntaxError that kills this ENTIRE file (that is what left
        // START PLAYING / Log in dead). One name, one owner, exposed only
        // through window.
        //
        // NOTE: never write a literal closing script tag anywhere in this file,
        // not even inside a comment or a template string -- in the HTML it
        // silently truncated the whole block and every handler below it.
        const assetUrl = (function () {
            if (typeof window.assetUrl === 'function') return window.assetUrl;
            return function assetUrl(pathOrUrl) {
                const raw = String(pathOrUrl || '').trim();
                if (!raw) return '';
                if (/^(https?:|data:|blob:)/i.test(raw)) return raw;
                if (raw.startsWith('./') || raw.startsWith('../')) return raw;
                return (window.ODDZONE_ASSET_PREFIX || './') + raw.replace(/^\/+/, '');
            };
        })();
        window.assetUrl = assetUrl;

        // Static <img> cards keep a readable repo-relative path in the markup
        // and are re-pointed at the deploy-safe URL the moment this script
        // runs, so the browser never keeps a request for a path that is
        // guaranteed to 404 (which paints the broken-image placeholder).
        // Moved here from <head>: with a sub-path deploy the prefix derived
        // from THIS file's location is the correct one.
        function applyStaticAssetSources() {
            document.querySelectorAll('img[data-asset-src]').forEach(function (img) {
                const resolved = assetUrl(img.getAttribute('data-asset-src'));
                if (resolved && resolved !== img.getAttribute('src')) img.setAttribute('src', resolved);
            });
        }
        applyStaticAssetSources();
        document.addEventListener('DOMContentLoaded', applyStaticAssetSources);
        window.applyStaticAssetSources = applyStaticAssetSources;

        let currentAuthMode = 'login';
        let userWalletBalance = 0;
        let activeUser = { name: "Player_One", email: "player@oddzone.ng" };
        let supabaseAuthClient = null;
        let selectedGameId = '';
        let selectedGameTitle = '';
        let selectedGameUrl = '';
        let activeGameFilter = 'all';
        let gameLaunchToken = 0;
        let activeTimedMatch = null;
        let pendingTimedMatchMode = null;
        let matchTimerInterval = null;
        let matchFinishFallback = null;
        let activeGameScore = 0;
        // Highest score banked so far in the current run. Survives the game
        // restarting itself after a death, so the total never goes backwards.
        let bankedGameScore = 0;
        let gameRestartTimer = null;
        let gameOverBannerTimer = null;
        let selectedStakeAmount = 1000;
        let activeStakeChallenge = null; // { id, gameId, stake, payout, status }
        let stakeOpenInProgress = false;
        let stakeScoreRetryInProgress = false;
        const settledDuelResultsShown = new Set();
        const settledDuelResultsInProgress = new Set();
        let serverPracticeXp = null;
        let serverPracticeXpClaimedOn = null;
        let serverPracticeScores = null;
        let practiceDataLoadInProgress = false;
        const practiceLeaderboardCache = new Map();
        const practiceLeaderboardRequests = new Set();
        const RAKE_PERCENT = 10;
        const MATCH_DURATION_MS = 120000; // 2 minutes per match
        // 8-Ball Pool is played in strict 1-minute runs: each player gets ONE
        // minute, counted from their first shot (never from page load or while
        // they are waiting for a rival). Every other game keeps 2 minutes.
        const POOL_RUN_DURATION_MS = 60000;
        const STORAGE_KEYS = {
            walletBalance: 'oddzone-wallet-balance',
            withdrawals: 'oddzone-withdrawals',
            transactions: 'oddzone-transactions',
            users: 'oddzone-users',
            currentUser: 'oddzone-current-user'
        };
        function profilePhotoStorageKey(user = activeUser) {
            const identity = user?.id || (user?.email || 'guest').toLowerCase();
            return `oddzone-profile-photo:${identity}`;
        }

        function getProfilePhoto(user = activeUser) {
            if (user?.photo) return user.photo;
            const key = profilePhotoStorageKey(user);
            try {
                return localStorage.getItem(key) || sessionStorage.getItem(key) || null;
            } catch (error) {
                console.warn('Could not read the saved profile photo:', error);
                return null;
            }
        }

        const GAME_CATALOG = [
            // 8-Ball Pool is the flagship: it is first in the catalog, the
            // featured card on the home screen and the first Popular tile.
            // It is the only module with a live duel + async stake mode.
            { id: '8ball', title: '8-Ball Pool', category: 'Pool arcade', group: 'arcade', icon: 'fa-circle-notch', tone: 'text-emerald-200', art: 'bg-emerald-950', preview: 'games/previews/8-ball-pool.svg', path: 'games/standalone/8-ball-pool.html' },
            { id: 'pipe-hopper', title: 'Pipe Hopper', category: 'Tap arcade', group: 'arcade', icon: 'fa-feather-pointed', tone: 'text-emerald-300', art: 'bg-teal-950', preview: 'games/previews/pipe-hopper.svg', path: 'games/standalone/pipe-hopper.html' },
            { id: 'breakout', title: 'Breakout', category: 'Brick breaker', group: 'arcade', icon: 'fa-table-cells', tone: 'text-orange-300', art: 'bg-orange-950', preview: 'games/previews/breakout.svg', path: 'games/standalone/breakout.html' },
            { id: 'cave-runner', title: 'Cave Runner 3D', category: 'Three.js runner', group: '3d', icon: 'fa-person-running', tone: 'text-orange-200', art: 'bg-stone-900', preview: 'games/previews/cave-runner.svg', path: 'games/cave-runner/dist/index.html' },
            { id: 'memory-match', title: 'Memory Match', category: 'Card memory', group: 'puzzle', icon: 'fa-clone', tone: 'text-pink-300', art: 'bg-rose-950', preview: 'games/previews/memory-match.svg', path: 'games/standalone/memory-match.html' },
            { id: 'hextris', title: 'Hextris', category: 'Puzzle hex', group: 'puzzle', icon: 'fa-cubes', tone: 'text-fuchsia-300', art: 'bg-purple-950', preview: 'games/previews/hextris.svg', path: 'games/hextris/index.html' },
            { id: 'piano-tiles', title: 'Piano Tiles', category: 'Music rhythm', group: 'arcade', icon: 'fa-music', tone: 'text-white', art: 'bg-neutral-900', preview: 'games/previews/piano-tiles.svg', path: 'games/standalone/piano-tiles.html' },
            { id: 'rail-runner-3d', title: 'Rail Runner 3D', category: '3D endless runner', group: '3d', icon: 'fa-person-running', tone: 'text-amber-200', art: 'bg-[#1b1f3a]', preview: 'games/previews/rail-runner-3d.svg', path: 'games/standalone/rail-runner-3d.html' },
            { id: 'block-blast', title: 'Block Blast', category: 'Block puzzle', group: 'puzzle', icon: 'fa-cubes', tone: 'text-blue-300', art: 'bg-blue-900', preview: 'games/previews/block-blast.svg', path: 'games/standalone/block_blast/index.html' }
        ];

        // ── Cross-module bridge ──────────────────────────────────────────────
        // matchmaking.js is an ES module, so it cannot see the `let` bindings
        // above (they are script-scoped, not properties of window). Every
        // guard in that file tested `window.activeUser` / `window.userWallet-
        // Balance`, which were permanently undefined -- so the guest check and
        // the balance check silently never ran and "Accept Duel" did nothing.
        // These getters stay live as the values are reassigned.
        Object.defineProperty(window, 'activeUser', {
            get: () => activeUser,
            configurable: true
        });
        Object.defineProperty(window, 'userWalletBalance', {
            get: () => userWalletBalance,
            configurable: true
        });

        // matchmaking.js also calls refreshWalletFromServer() and
        // renderActiveChallenges() from its realtime handler. Those are
        // hoisted function DECLARATIONS, so the calls resolve on their own
        // within this script -- the only thing needed is a reference tha
        // the module can see, so plain assignment is enough.
        //
        // Do NOT use a lazy eval-based getter here. An earlier version did,
        // and it broke the entire page: the getter body referenced bindings
        // declared further down the file, and the resulting throw aborted
        // top-level execution, so every `const` after this point (including
        // GAME_PLAYER_BASES) silently never initialised.
        //
        // The forwarder must call the captured binding, NOT the bare name.
        // `(...args) => refreshWalletFromServer(...args)` recurses forever:
        // the identifier resolves through the window property that this very
        // line defines, so the arrow calls itself until the stack overflows
        // ("Maximum call stack size exceeded" in refreshWalletFromServer).
        // Capturing the declaration in a const first pins the real function
        // before the global is shadowed, so the call can no longer loop.
        // matchmaking.js delegates its realtime work to the duel channel
        // defined further down, which owns the whole
        // QUEUED -> MATCHED -> PLAYING -> WON/LOST/TIE flow. Plain assignmen
        // for the same reason as the two forwarders below.
        window.subscribeDuelRealtime = subscribeDuelRealtime;
        window.acceptStakeChallenge = acceptStakeChallenge;

        const __refreshWalletFromServer = refreshWalletFromServer;
        const __renderActiveChallenges = renderActiveChallenges;
        window.refreshWalletFromServer = (...args) => __refreshWalletFromServer(...args);
        window.renderActiveChallenges = (...args) => __renderActiveChallenges(...args);

        function setGameFilter(group) {
            activeGameFilter = group;
            document.querySelectorAll('.game-filter-chip').forEach(chip => {
                const isActive = chip.dataset.filter === group;
                chip.classList.toggle('active', isActive);
                chip.classList.toggle('font-bold', isActive);
                chip.classList.toggle('text-slate-300', !isActive);
            });
            renderGameCards();
        }

        function visibleGames() {
            const query = (document.getElementById('game-search')?.value || '').trim().toLowerCase();
            return GAME_CATALOG.filter(game => {
                const matchesGroup = activeGameFilter === 'all' || game.group === activeGameFilter;
                const matchesQuery = !query || `${game.title} ${game.category}`.toLowerCase().includes(query);
                return matchesGroup && matchesQuery;
            });
        }

        const GAME_PLAYER_BASES = {
            'pipe-hopper': 1890,
            'breakout': 1420,
            'cave-runner': 1670,
            'memory-match': 980,
            'hextris': 2780,
            'piano-tiles': 2310,
            'rail-runner-3d': 1820,
            '8ball': 2540
        };

        function getGamePlayerCount(gameId) {
            const base = GAME_PLAYER_BASES[gameId] || 1200;
            const minuteSeed = Math.floor(Date.now() / 60000) % 60;
            const variance = Math.sin((gameId || '').length * 7 + minuteSeed) * 95 + ((minuteSeed * 13) % 47);
            return Math.max(320, Math.floor(base + variance));
        }

        function renderGameCards() {
            const grid = document.getElementById('games-grid');
            const count = document.getElementById('lobby-game-count');
            const games = visibleGames();
            if (count) count.textContent = String(games.length);
            renderHomePopularGames();
            if (!grid) return;
            grid.replaceChildren();
            if (!games.length) {
                const empty = document.createElement('p');
                empty.className = 'col-span-2 rounded-xl border border-white/10 bg-cardBg px-4 py-6 text-center text-xs text-slate-400';
                empty.textContent = 'No games match that search.';
                grid.appendChild(empty);
                return;
            }
            games.forEach(game => {
                const card = document.createElement('button');
                card.type = 'button';
                card.className = 'app-row group flex items-center gap-3 p-3 text-left transition hover:border-cyan-300/50';
                card.addEventListener('click', () => openGameOptions(game.id));

                const art = document.createElement('img');
                art.className = 'h-16 w-24 shrink-0 rounded-xl object-cover';
                art.src = assetUrl(game.preview);
                art.alt = `${game.title} game preview`;
                art.loading = 'lazy';

                const details = document.createElement('div');
                details.className = 'min-w-0 flex-1';
                const title = document.createElement('p');
                title.className = 'truncate text-sm font-bold';
                title.textContent = game.title;
                const action = document.createElement('div');
                action.className = 'mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-400';

                const meta = document.createElement('div');
                meta.className = 'flex items-center gap-2';
                const type = document.createElement('span');
                type.textContent = game.category;
                const liveCount = document.createElement('span');
                liveCount.className = 'flex items-center gap-1 font-semibold text-emerald-400';
                liveCount.innerHTML = `<span class="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse"></span>${getGamePlayerCount(game.id).toLocaleString()} playing`;
                meta.append(type, liveCount);

                const play = document.createElement('span');
                play.className = 'shrink-0 font-semibold text-cyan-200';
                play.innerHTML = 'Play <i class="fa-solid fa-arrow-right ml-1" aria-hidden="true"></i>';
                action.append(meta, play);
                details.append(title, action);
                card.append(art, details);
                grid.appendChild(card);
            });
        }

        function renderHomePopularGames() {
            const grid = document.getElementById('home-popular-games');
            if (!grid) return;
            grid.replaceChildren();
            // The featured Pool card sits above the four-game popular preview.
            const popularGameIds = ['cave-runner', 'pipe-hopper', 'block-blast', 'piano-tiles'];
            const popularList = popularGameIds.map(id => GAME_CATALOG.find(g => g.id === id)).filter(Boolean);
            popularList.forEach(game => {
                const card = document.createElement('button');
                card.type = 'button';
                card.className = 'app-panel min-w-0 p-3 text-left transition hover:border-fuchsia-300/50';
                card.addEventListener('click', () => openGameOptions(game.id));
                const preview = document.createElement('img');
                preview.className = 'mb-3 block aspect-[16/9] w-full rounded-xl object-cover';
                preview.src = assetUrl(game.preview);
                preview.alt = `${game.title} game preview`;
                preview.loading = 'lazy';
                const title = document.createElement('span');
                title.className = 'block truncate text-xs font-bold';
                title.textContent = game.title;
                const type = document.createElement('span');
                type.className = 'mt-1 block truncate text-[10px] text-slate-400';
                type.textContent = game.category;
                const liveCount = document.createElement('span');
                liveCount.className = 'mt-1 flex items-center gap-1 text-[9px] font-semibold text-emerald-400';
                liveCount.innerHTML = `<span class="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse"></span>${getGamePlayerCount(game.id).toLocaleString()} playing`;
                const action = document.createElement('span');
                action.className = 'mt-2 block text-[10px] font-bold text-fuchsia-300';
                action.textContent = 'Play trial →';
                card.append(preview, title, type, liveCount, action);
                grid.appendChild(card);
            });
        }

        function readLocalPracticeScores() {
            try {
                const storedScores = JSON.parse(localStorage.getItem('oddzone-practice-scores') || '[]');
                return Array.isArray(storedScores) ? storedScores : [];
            } catch (error) {
                return [];
            }
        }

        function saveLocalPracticeScores(scores) {
            localStorage.setItem('oddzone-practice-scores', JSON.stringify(scores.slice(0, 50)));
        }

        function markLocalPracticeScoreSynced(clientRunId, synced = true) {
            const scores = readLocalPracticeScores();
            const score = scores.find(item => item.clientRunId === clientRunId);
            if (!score) return;
            score.practiceSynced = synced !== false;
            saveLocalPracticeScores(scores);
        }

        function readPracticeScores() {
            if (activeUser.id && !activeUser.isGuest && Array.isArray(serverPracticeScores)) {
                return serverPracticeScores;
            }
            return readLocalPracticeScores();
        }

        function practiceScoreFromServer(row) {
            return {
                id: row.id,
                clientRunId: row.client_run_id,
                game: GAME_CATALOG.find(game => game.id === row.game_id)?.title || 'Arcade Game',
                gameId: row.game_id,
                mode: 'practice',
                playerName: activeUser.name || 'Player',
                playerEmail: activeUser.email || '',
                score: Number(row.score),
                durationSeconds: Number(row.duration_seconds),
                completedAt: row.created_at,
                practiceSynced: true
            };
        }

        function setPracticeSyncStatus(message, isError = false) {
            const status = document.getElementById('practice-sync-status');
            if (!status) return;
            status.textContent = message;
            status.classList.toggle('text-rose-300', isError);
            status.classList.toggle('text-emerald-300', !isError && Boolean(message));
        }

        async function loadPracticeAccountData() {
            if (practiceDataLoadInProgress || !activeUser.id || activeUser.isGuest) return;
            const client = getSupabaseAuthClient();
            if (!client) {
                setPracticeSyncStatus('Could not connect to sync practice progress.', true);
                return;
            }

            const userId = activeUser.id;
            const userEmail = (activeUser.email || '').toLowerCase();
            practiceDataLoadInProgress = true;
            setPracticeSyncStatus('Syncing practice progress…');
            try {
                const { data: profile, error: profileError } = await client
                    .from('profiles')
                    .select('practice_xp, practice_xp_claimed_on')
                    .eq('id', userId)
                    .maybeSingle();
                if (profileError) throw profileError;
                if (activeUser.id !== userId) return;
                if (!profile) throw new Error('No profile found for practice progress.');

                serverPracticeXp = Number(profile.practice_xp) || 0;
                serverPracticeXpClaimedOn = profile.practice_xp_claimed_on || null;
                updatePracticeRewardDisplay();

                const localScores = readLocalPracticeScores();
                const ownedScores = localScores.filter(score =>
                    (score.playerEmail || '').toLowerCase() === userEmail
                );
                let localScoresChanged = false;
                for (const score of ownedScores) {
                    if (!score.clientRunId) {
                        score.clientRunId = createStakeRequestId();
                        localScoresChanged = true;
                    }
                    if (typeof score.practiceSynced !== 'boolean') {
                        score.practiceSynced = false;
                        localScoresChanged = true;
                    }
                }
                if (localScoresChanged) saveLocalPracticeScores(localScores);

                for (const score of ownedScores) {
                    if (activeUser.id !== userId) return;
                    if (score.practiceSynced) continue;
                    if (!GAME_CATALOG.some(game => game.id === score.gameId)
                        || !Number.isSafeInteger(Number(score.score))
                        || Number(score.score) < 0) {
                        score.practiceSynced = true;
                        markLocalPracticeScoreSynced(score.clientRunId);
                        continue;
                    }
                    const { error } = await client.rpc('record_practice_score', {
                        p_client_run_id: score.clientRunId,
                        p_game_id: score.gameId,
                        p_score: Number(score.score),
                        p_duration_seconds: Math.min(120, Math.max(1, Number(score.durationSeconds) || 120))
                    });
                    if (activeUser.id !== userId) return;
                    if (error) {
                        console.warn('Could not sync a saved practice score:', error);
                        setPracticeSyncStatus('Some saved scores could not sync. They will retry next time you sign in.', true);
                        continue;
                    }
                    score.practiceSynced = true;
                    markLocalPracticeScoreSynced(score.clientRunId);
                }

                const { data: rows, error: scoresError } = await client
                    .from('practice_scores')
                    .select('id, client_run_id, game_id, score, duration_seconds, created_at')
                    .eq('user_id', userId)
                    .order('created_at', { ascending: false })
                    .limit(50);
                if (scoresError) throw scoresError;
                if (activeUser.id !== userId) return;
                serverPracticeScores = (rows || []).map(practiceScoreFromServer);
                practiceLeaderboardCache.clear();
                renderDashboardScores();
                renderProfileStats();
                const hasPendingLocalScores = ownedScores.some(score => !score.practiceSynced);
                if (!hasPendingLocalScores) setPracticeSyncStatus('Practice progress synced to your account.');
                renderLocalScoreLeaderboard();
            } catch (error) {
                console.warn('Could not sync practice progress:', error);
                setPracticeSyncStatus(error?.message || 'Could not sync practice progress.', true);
            } finally {
                practiceDataLoadInProgress = false;
            }
        }

        async function refreshPracticeXpFromServer() {
            if (!activeUser.id || activeUser.isGuest) return;
            const client = getSupabaseAuthClient();
            if (!client) throw new Error('Could not connect to refresh practice XP.');

            const userId = activeUser.id;
            const { data: profile, error } = await client
                .from('profiles')
                .select('practice_xp')
                .eq('id', userId)
                .maybeSingle();
            if (error) throw error;
            if (activeUser.id !== userId) return;
            if (!profile) throw new Error('No profile found to refresh practice XP.');

            serverPracticeXp = Number(profile.practice_xp) || 0;
            updatePracticeRewardDisplay();
        }

        function practiceStorageKey(suffix) {
            return `oddzone-${suffix}:${(activeUser.email || 'guest').toLowerCase()}`;
        }

        function getPracticeXp() {
            if (activeUser.id && !activeUser.isGuest) return Number(serverPracticeXp) || 0;
            return Number(localStorage.getItem(practiceStorageKey('practice-xp'))) || 0;
        }

        function updatePracticeDashboard() {
            const today = new Date().toDateString();
            const todaysScores = readPracticeScores().filter(result =>
                (!result.playerEmail || result.playerEmail.toLowerCase() === activeUser.email.toLowerCase()) &&
                new Date(result.completedAt).toDateString() === today
            ).length;
            const count = document.getElementById('daily-quest-count');
            const progress = document.getElementById('daily-quest-progress');
            if (count) count.textContent = `${Math.min(todaysScores, 3)}/3`;
            if (progress) progress.style.width = `${Math.min(todaysScores / 3, 1) * 100}%`;
            updatePracticeRewardDisplay();
        }

        function updatePracticeRewardDisplay() {
            const xp = getPracticeXp();
            ['practice-xp-balance', 'wallet-practice-xp'].forEach(id => {
                const node = document.getElementById(id);
                if (node) node.textContent = `${xp.toLocaleString()} XP`;
            });
            const isCloudAccount = Boolean(activeUser.id && !activeUser.isGuest);
            const claimedToday = isCloudAccount
                ? serverPracticeXpClaimedOn === new Date().toISOString().slice(0, 10)
                : localStorage.getItem(practiceStorageKey('daily-claim-date')) === new Date().toDateString();
            ['home-daily-claim', 'rewards-daily-claim'].forEach(id => {
                const button = document.getElementById(id);
                if (!button) return;
                button.textContent = claimedToday ? 'Claimed today' : 'Claim reward';
                button.disabled = claimedToday;
                button.classList.toggle('opacity-50', claimedToday);
                button.classList.toggle('cursor-not-allowed', claimedToday);
            });
        }

        async function claimDailyReward() {
            if (activeUser.id && !activeUser.isGuest) {
                const client = getSupabaseAuthClient();
                if (!client) {
                    setPracticeSyncStatus('Reconnect before claiming your daily XP.', true);
                    return;
                }
                const buttons = ['home-daily-claim', 'rewards-daily-claim']
                    .map(id => document.getElementById(id))
                    .filter(Boolean);
                buttons.forEach(button => { button.disabled = true; });
                try {
                    const { data, error } = await client.rpc('claim_daily_practice_xp');
                    if (error) throw error;
                    if (!data || !Number.isFinite(Number(data.practice_xp))) {
                        throw new Error('The server did not confirm the practice XP balance.');
                    }
                    serverPracticeXp = Number(data.practice_xp);
                    serverPracticeXpClaimedOn = data.claimed_on || null;
                    updatePracticeRewardDisplay();
                    setPracticeSyncStatus(data.claimed
                        ? 'Daily reward claimed: 50 practice XP.'
                        : 'You already claimed today’s practice XP.');
                } catch (error) {
                    console.warn('Could not claim daily practice XP:', error);
                    setPracticeSyncStatus(error?.message || 'Could not claim daily practice XP.', true);
                    updatePracticeRewardDisplay();
                    alert(error?.message || 'Could not claim daily practice XP. Please try again.');
                }
                return;
            }

            const key = practiceStorageKey('daily-claim-date');
            const today = new Date().toDateString();
            if (localStorage.getItem(key) === today) return;
            localStorage.setItem(key, today);
            localStorage.setItem(practiceStorageKey('practice-xp'), String(getPracticeXp() + 50));
            updatePracticeRewardDisplay();
        }

        async function inviteFriend() {
            const inviteUrl = new URL(window.location.href);
            inviteUrl.searchParams.set('invite', activeUser.name || 'player');
            const shareData = { title: 'Join me on OddZone', text: 'Try a skill game with me on OddZone.', url: inviteUrl.toString() };
            try {
                if (navigator.share) {
                    await navigator.share(shareData);
                    return;
                }
                await navigator.clipboard.writeText(shareData.url);
                alert('Invite link copied.');
            } catch (error) {
                if (error.name !== 'AbortError') window.prompt('Copy your invite link:', shareData.url);
            }
        }

        function renderLocalScores() {
            const list = document.getElementById('dashboard-score-list');
            if (!list) return;
            updatePracticeDashboard();

            const scores = readPracticeScores().filter(result =>
                !result.playerEmail || result.playerEmail.toLowerCase() === activeUser.email.toLowerCase()
            ).slice(0, 3);
            list.replaceChildren();

            if (!scores.length) {
                const emptyState = document.createElement('p');
                emptyState.className = 'rounded-xl border border-white/10 bg-cardBg px-4 py-3 text-xs text-slate-400';
                emptyState.textContent = 'Your completed score trials will appear here.';
                list.appendChild(emptyState);
                return;
            }

            scores.forEach(result => {
                const row = document.createElement('div');
                row.className = 'flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-cardBg px-4 py-3';
                const info = document.createElement('div');
                info.className = 'min-w-0';
                const gameName = document.createElement('p');
                gameName.className = 'truncate text-xs font-bold';
                gameName.textContent = result.game || 'OddZone Sky Patrol';
                const date = document.createElement('p');
                date.className = 'mt-1 text-[10px] text-slate-500';
                date.textContent = new Date(result.completedAt).toLocaleString();
                const score = document.createElement('p');
                score.className = 'shrink-0 font-mono text-sm font-extrabold text-accentGreen';
                score.textContent = `${Number(result.score || 0).toLocaleString()} pts`;
                info.append(gameName, date);
                row.append(info, score);
                list.appendChild(row);
            });
        }

        async function renderRemoteScores() {
            const list = document.getElementById('remote-score-list');
            if (!list) return;

            const client = getSupabaseAuthClient();
            if (!client) {
                list.innerHTML = '<p class="rounded-xl border border-white/10 bg-cardBg px-4 py-3 text-xs text-slate-400">Sign in to view live player results.</p>';
                return;
            }

            try {
                // The bets mirror has one row per settled match; reading the
                // two challenge rows duplicated each result and included
                // unsubmitted scores in the public results list.
                let { data, error } = await client
                    .from('bets')
                    .select('id, game_title, game_id, score, creator_score, opponent_score, stake, status, created_at, user_id')
                    .eq('status', 'matched')
                    .order('created_at', { ascending: false })
                    .limit(10);

                if (error || !data || data.length === 0) {
                    const fallback = await client
                        .from('stake_challenges')
                        .select('id, game_id, score, stake, status, created_at, user_id, score_submitted_at')
                        .eq('status', 'matched')
                        .not('score_submitted_at', 'is', null)
                        .order('created_at', { ascending: false })
                        .limit(10);
                    if (!fallback.error) data = fallback.data;
                }

                list.replaceChildren();

                if (!data || !data.length) {
                    const emptyState = document.createElement('p');
                    emptyState.className = 'rounded-xl border border-white/10 bg-cardBg px-4 py-3 text-xs text-slate-400';
                    emptyState.textContent = 'No recent scores from other players yet.';
                    list.appendChild(emptyState);
                    return;
                }

                data.forEach(rowData => {
                    const result = {
                        ...rowData,
                        game: rowData.game_title,
                        score: Math.max(
                            Number(rowData.creator_score ?? rowData.score ?? 0),
                            Number(rowData.opponent_score ?? 0)
                        )
                    };
                    const row = document.createElement('div');
                    row.className = 'flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-cardBg px-4 py-3';
                    const info = document.createElement('div');
                    info.className = 'min-w-0';
                    const gameTitle = result.game || (GAME_CATALOG.find(g => g.id === result.game_id)?.title) || result.game_id || 'Arcade Match';
                    const gameName = document.createElement('p');
                    gameName.className = 'truncate text-xs font-bold text-white';
                    gameName.textContent = gameTitle;
                    const date = document.createElement('p');
                    date.className = 'mt-1 text-[10px] text-slate-500';
                    date.textContent = result.created_at ? new Date(result.created_at).toLocaleString() : 'Recent';
                    const score = document.createElement('p');
                    score.className = 'shrink-0 font-mono text-sm font-extrabold text-cyan-300';
                    score.textContent = `${Number(result.score || 0).toLocaleString()} pts`;
                    info.append(gameName, date);
                    row.append(info, score);
                    list.appendChild(row);
                });
            } catch (e) {
                console.warn('Error fetching remote scores:', e);
                list.innerHTML = '<p class="rounded-xl border border-white/10 bg-cardBg px-4 py-3 text-xs text-slate-400">Unable to load remote scores right now.</p>';
            }
        }

        function renderDashboardScores() {
            renderLocalScores();
            renderRemoteScores();
            renderLocalScoreLeaderboard();
            if (typeof window.loadPendingBets === 'function') {
                window.loadPendingBets();
            }
        }

        function renderPracticeLeaderboardRows(list, entries, emptyMessage) {
            list.replaceChildren();
            if (!entries.length) {
                const emptyState = document.createElement('p');
                emptyState.className = 'rounded-xl border border-white/10 bg-cardBg px-4 py-3 text-xs text-slate-400';
                emptyState.textContent = emptyMessage;
                list.appendChild(emptyState);
                return;
            }

            entries.forEach((entry, index) => {
                const row = document.createElement('div');
                row.className = 'flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-cardBg px-4 py-3';
                const info = document.createElement('div');
                info.className = 'min-w-0';
                const player = document.createElement('p');
                player.className = 'truncate text-xs font-semibold';
                player.textContent = `${index + 1}. ${entry.player_name || entry.playerName || 'Player'}`;
                const game = document.createElement('p');
                game.className = 'mt-1 truncate text-[10px] text-slate-500';
                game.textContent = GAME_CATALOG.find(candidate => candidate.id === entry.game_id || candidate.id === entry.gameId)?.title || 'Practice';
                const score = document.createElement('p');
                score.className = 'shrink-0 font-mono text-sm font-extrabold text-accentGreen';
                score.textContent = `${Number(entry.score || 0).toLocaleString()} pts`;
                info.append(player, game);
                row.append(info, score);
                list.appendChild(row);
            });
        }

        function renderLocalScoreLeaderboard() {
            const list = document.getElementById('local-score-leaderboard');
            if (!list) return;
            const scope = document.getElementById('practice-leaderboard-scope');
            const client = getSupabaseAuthClient();
            if (scope) scope.textContent = client ? 'Global' : 'This device';
            if (client) {
                if (practiceLeaderboardCache.has('all')) {
                    renderPracticeLeaderboardRows(list, practiceLeaderboardCache.get('all'), 'No practice scores have been posted yet.');
                    return;
                }
                if (practiceLeaderboardRequests.has('all')) return;
                list.innerHTML = '<p class="rounded-xl border border-white/10 bg-cardBg px-4 py-3 text-xs text-slate-400">Loading global scores…</p>';
                practiceLeaderboardRequests.add('all');
                client.rpc('get_practice_leaderboard', { p_game_id: null })
                    .then(({ data, error }) => {
                        if (error) throw error;
                        const entries = Array.isArray(data) ? data : [];
                        practiceLeaderboardCache.set('all', entries);
                        renderPracticeLeaderboardRows(list, entries, 'No practice scores have been posted yet.');
                    })
                    .catch(error => {
                        console.warn('Could not load the global practice leaderboard:', error);
                        list.innerHTML = '<p class="rounded-xl border border-white/10 bg-cardBg px-4 py-3 text-xs text-rose-300">Global practice scores could not be loaded.</p>';
                    })
                    .finally(() => practiceLeaderboardRequests.delete('all'));
                return;
            }

            const scores = readPracticeScores()
                .filter(result => Number.isSafeInteger(result.score) && result.score >= 0)
                .sort((first, second) => second.score - first.score)
                .slice(0, 10);
            renderPracticeLeaderboardRows(list, scores, 'Complete a score trial to appear here.');
        }

        function getWithdrawalStatusLabel(status) {
            return status === 'Approved' ? 'Completed' : status;
        }

        function renderWalletTransactions() {
            const list = document.getElementById('wallet-transaction-list');
            if (!list) return;

            const transactions = JSON.parse(localStorage.getItem(STORAGE_KEYS.transactions) || '[]');
            if (!transactions.length) {
                list.innerHTML = `
                    <div class="bg-cardBg p-4 rounded-2xl border border-white/10">
                        <p class="font-bold text-sm">No wallet activity yet</p>
                        <p class="mt-1 text-[10px] text-slate-400">Deposits, withdrawals, and match settlements will show here.</p>
                    </div>
                `;
            } else {
                list.innerHTML = transactions.map(transaction => {
                    const isPositive = transaction.type === 'deposit' || transaction.type === 'bonus';
                    const sign = isPositive ? '+' : '-';
                    const colorClass = isPositive ? 'text-accentGreen' : 'text-rose-400';
                    const icon = transaction.type === 'withdrawal' ? 'fa-arrow-up' : 'fa-arrow-down';
                    const detail = transaction.detail || 'Just now';
                    return `
                        <div class="bg-cardBg p-4 rounded-2xl border border-white/10 flex justify-between items-center">
                            <div class="flex items-center space-x-3">
                                <div class="w-10 h-10 rounded-xl ${isPositive ? 'bg-accentGreen/10 text-accentGreen' : 'bg-rose-500/10 text-rose-400'} flex items-center justify-center">
                                    <i class="fa-solid ${icon}"></i>
                                </div>
                                <div>
                                    <p class="font-bold text-sm">${transaction.title}</p>
                                    <p class="text-[10px] text-slate-400">${detail}</p>
                                </div>
                            </div>
                            <span class="font-bold ${colorClass} text-sm">${sign}₦${Number(transaction.amount).toLocaleString()}</span>
                        </div>
                    `;
                }).join('');
            }

            const withdrawalPanel = document.getElementById('withdrawal-history-panel');
            const withdrawalList = document.getElementById('withdrawal-history-list');
            const withdrawals = JSON.parse(localStorage.getItem(STORAGE_KEYS.withdrawals) || '[]');
            if (withdrawalPanel && withdrawalList) {
                if (withdrawals.length) {
                    withdrawalPanel.classList.remove('hidden');
                    withdrawalList.innerHTML = withdrawals.map(withdrawal => {
                        const statusClass = withdrawal.status === 'Pending' ? 'text-amber-400' : withdrawal.status === 'Processing' ? 'text-blue-400' : 'text-accentGreen';
                        return `
                            <div class="bg-cardBg p-4 rounded-2xl border border-white/10">
                                <div class="flex justify-between items-center">
                                    <div>
                                        <p class="font-bold text-sm">${withdrawal.bankName}</p>
                                        <p class="text-[10px] text-slate-400">${withdrawal.accountNumber}</p>
                                    </div>
                                    <span class="text-xs font-bold ${statusClass}">${getWithdrawalStatusLabel(withdrawal.status)}</span>
                                </div>
                                <div class="mt-2 flex justify-between items-center text-xs text-slate-400">
                                    <span>₦${Number(withdrawal.amount).toLocaleString()}</span>
                                    <span>${new Date(withdrawal.time).toLocaleDateString()}</span>
                                </div>
                            </div>
                        `;
                    }).join('');
                } else {
                    withdrawalPanel.classList.add('hidden');
                }
            }
        }

        updateWalletDisplay();
        initializeSupabaseAuth();

        function setAuthStatus(message, isError = false) {
            const status = document.getElementById('auth-status');
            if (!status) return;
            status.textContent = message;
            status.classList.toggle('text-rose-300', isError);
            status.classList.toggle('text-slate-400', !isError);
        }

        // ── REAL EMAIL OTP DELIVERY ───────────────────────────────────────────
        // Sends a genuine 6-digit code to the user's inbox (Gmail/Outlook/etc).
        //
        // Delivery uses EmailJS. To turn it on:
        //   1. Create a free account at https://www.emailjs.com
        //   2. Add an email service (e.g. Gmail) and connect your accoun
        //   3. Create a template with these variables:
        //        {{to_email}}  – recipient address
        //        {{to_name}}   – recipient display name
        //        {{otp_code}}  – the 6-digit code
        //        {{username}}  – the chosen gamer tag
        //   4. Put the three IDs below into supabase-config.js
        //
        // Until then the app refuses to issue a code rather than pretending one
        // was sent, so nobody can register with a code that was never emailed.
        const OTP_TTL_MS = 15 * 60 * 1000;
        const OTP_MAX_ATTEMPTS = 5;
        const OTP_RESEND_COOLDOWN_MS = 30 * 1000;

        function getEmailJsConfig() {
            const cfg = window.ODDZONE_CONFIG?.emailjs || {};
            return {
                serviceId: cfg.serviceId || '',
                templateId: cfg.templateId || '',
                publicKey: cfg.publicKey || '',
                welcomeTemplateId: cfg.welcomeTemplateId || ''
            };
        }

        function isEmailJsConfigured() {
            const { serviceId, templateId, publicKey } = getEmailJsConfig();
            return Boolean(serviceId && templateId && publicKey);
        }

        function generateOtpCode() {
            // Cryptographically random 6-digit code, zero-padded.
            const buf = new Uint32Array(2);
            (window.crypto || window.msCrypto).getRandomValues(buf);
            const n = (buf[0] * 4294967296 + buf[1]) % 1000000;
            return String(n).padStart(6, '0');
        }

        // Returns { sent: true } or { sent: false, reason } so the UI can be honest.
        async function sendOtpEmail(email, otpCode, username) {
            const { serviceId, templateId, publicKey } = getEmailJsConfig();

            if (!isEmailJsConfigured()) {
                console.warn('[OddZone] Email delivery is not configured — cannot send a real code.');
                return { sent: false, reason: 'not_configured' };
            }
            if (!window.emailjs) {
                return { sent: false, reason: 'sdk_missing' };
            }

            try {
                window.emailjs.init({ publicKey });
                await window.emailjs.send(serviceId, templateId, {
                    to_email: email,
                    to_name: username || 'Player',
                    otp_code: otpCode,
                    username: username || 'Player',
                    reply_to: email
                });
                return { sent: true };
            } catch (e) {
                console.warn('[OddZone] EmailJS send failed:', e);
                return { sent: false, reason: 'send_failed', detail: describeEmailJsError(e) };
            }
        }

        // EmailJS rejections are opaque objects ({text, status}), and the same
        // status can mean different things. Turn them into a reason we can act on
        // instead of a single generic "try again" message.
        function describeEmailJsError(err) {
            const text = String(err?.text || err?.message || err || '');
            const status = Number(err?.status || 0);
            if (/quota|limit|upgrade/i.test(text)) {
                return { kind: 'quota', status, text };
            }
            if (/template/i.test(text) && /not found|does not exist|invalid/i.test(text)) {
                return { kind: 'bad_template', status, text };
            }
            if (/service/i.test(text) && /not found|does not exist|invalid/i.test(text)) {
                return { kind: 'bad_service', status, text };
            }
            if (/origin|domain|cors|not allowed/i.test(text)) {
                return { kind: 'origin', status, text };
            }
            if (/too many|rate/i.test(text)) {
                return { kind: 'rate', status, text };
            }
            // A network-level failure (SDK blocked by an extension, offline,
            // firewall) usually arrives with no usable text at all.
            if (!text || /failed to fetch|networkerror|load failed/i.test(text)) {
                return { kind: 'network', status, text: text || 'no response from the email service' };
            }
            return { kind: 'unknown', status, text };
        }

        function isOtpExpired(pending) {
            return !pending || (Date.now() - (pending.timestamp || 0)) > OTP_TTL_MS;
        }

        // ── WELCOME EMAIL ──────────────────────────────────────────────────────
        // Sent once, after the account is actually created. Fire-and-forget:
        // the user's account is already valid, so a mail failure must never
        // block sign-up or show an error on the auth screen.
        async function sendWelcomeEmail(email, username) {
            const { serviceId, publicKey, welcomeTemplateId } = getEmailJsConfig();
            if (!isEmailJsConfigured() || !welcomeTemplateId) {
                console.warn('[OddZone] Welcome email skipped — welcome template not configured.');
                return { sent: false, reason: 'not_configured' };
            }
            if (!window.emailjs) return { sent: false, reason: 'sdk_missing' };

            try {
                window.emailjs.init({ publicKey });
                await window.emailjs.send(serviceId, welcomeTemplateId, {
                    to_email: email,
                    to_name: username || 'Player',
                    username: username || 'Player',
                    reply_to: email
                });
                console.log(`[OddZone] Welcome email sent to ${email}`);
                return { sent: true };
            } catch (e) {
                console.warn('[OddZone] Welcome email failed:', e);
                const detail = describeEmailJsError(e);
                // The OTP already proved this template path works, so a welcome
                // failure is almost always the welcome template ID being wrong.
                return { sent: false, reason: 'send_failed', detail };
                return { sent: false, reason: 'send_failed', detail: String(e?.message || e) };
            }
        }


        // ── IN-APP NOTIFICATION HELPER ────────────────────────────────────────
        function addInAppNotification(title, body, type = 'info', notificationId = null, eventKey = null, challengeId = null) {
            const key = 'oddzone-user-notifications';
            const notifs = JSON.parse(localStorage.getItem(key) || '[]');
            const id = notificationId || 'notif-' + Date.now();
            if (notifs.some(notification => notification.id === id
                || (eventKey && notification.eventKey === eventKey))) return;
            notifs.unshift({
                id,
                title,
                body,
                type,
                read: false,
                timestamp: Date.now(),
                timeLabel: 'Just now',
                eventKey,
                challengeId
            });
            localStorage.setItem(key, JSON.stringify(notifs.slice(0, 50)));
            updateNotificationBadge();
        }

        function updateNotificationBadge() {
            const badge = document.getElementById('notif-badge');
            if (!badge) return;
            const localNotifications = getStoredNotifications();
            const serverEventKeys = new Set(remoteDuelNotifications.map(notification => notification.eventKey));
            const notifications = [...remoteDuelNotifications,
                ...localNotifications.filter(notification => !serverEventKeys.has(notification.eventKey))];
            const unread = notifications.filter(notification => !notification.read).length;
            badge.textContent = unread > 99 ? '99+' : String(unread);
            badge.classList.toggle('hidden', unread === 0);
        }


        function getSupabaseAuthClient() {
            if (supabaseAuthClient) return supabaseAuthClient;
            const sharedClient = window.supabaseClientInstance;
            if (sharedClient?.auth?.getSession && sharedClient?.from) {
                supabaseAuthClient = sharedClient;
                return supabaseAuthClient;
            }
            const config = window.ODDZONE_CONFIG?.supabase || window.ODDZONE_SUPABASE_CONFIG || {};
            if (!window.supabase?.createClient || !config.url || !config.anonKey) return null;
            supabaseAuthClient = window.supabase.createClient(config.url, config.anonKey, {
                auth: { autoRefreshToken: true, detectSessionInUrl: true, persistSession: true }
            });
            return supabaseAuthClient;
        }

        async function runWithFreshSupabaseSession(client, operation) {
            let result = await operation();
            if (!result?.error || !/jwt expired|token is expired/i.test(result.error.message || '')) {
                return result;
            }

            const { data, error } = await client.auth.refreshSession();
            if (error || !data?.session) {
                throw new Error('Your login session expired. Please sign out and sign back in, then retry the challenge.');
            }

            result = await operation();
            if (result?.error && /jwt expired|token is expired/i.test(result.error.message || '')) {
                throw new Error('Your login session expired. Please sign out and sign back in, then retry the challenge.');
            }
            return result;
        }

        function showAuthenticatedApp(user, walletBalance) {
            const email = (user.email || '').toLowerCase();
            const metadata = user.user_metadata || {};
            const name = user.name || metadata.username || metadata.full_name || metadata.name || email.split('@')[0] || 'Player';
            enterApp({
                id: user.id || null,
                name,
                email,
                photo: user.photo || metadata.avatar_url || null,
                isGuest: Boolean(user.isGuest),
                walletBalance: walletBalance ?? user.walletBalance ?? 0,
                isVerified: Boolean(user.isVerified),
                kyc: user.kyc || null
            });
        }

        async function syncUserProfile(user) {
            const email = (user.email || '').toLowerCase();
            const metadata = user.user_metadata || {};
            const username = metadata.username || metadata.full_name || metadata.name || email.split('@')[0] || 'Player';
            if (activeUser.id !== user.id) {
                serverPracticeXp = null;
                serverPracticeXpClaimedOn = null;
                serverPracticeScores = null;
                practiceLeaderboardCache.clear();
            }
            let walletBalance = 0;
            let isVerified = false;
            let kyc = null;
            let localUser = null;

            const client = getSupabaseAuthClient();
            if (client && user.id) {
                try {
                    const { data: profile, error } = await client
                        .from('profiles')
                        .select('*')
                        .eq('id', user.id)
                        .maybeSingle();

                    if (profile) {
                        walletBalance = Number(profile.wallet_balance || 0);
                        serverPracticeXp = Number(profile.practice_xp || 0);
                        serverPracticeXpClaimedOn = profile.practice_xp_claimed_on || null;
                        isVerified = Boolean(profile.is_verified);
                        if (isVerified) {
                            kyc = {
                                type: profile.kyc_type || 'bvn',
                                idMasked: profile.kyc_id_masked || '***',
                                name: profile.verified_legal_name || username,
                                legalName: profile.verified_legal_name || '',
                                legalNameVerifiedAt: profile.legal_name_verified_at || '',
                                bankCode: profile.bank_code || '',
                                bankName: profile.bank_name || '',
                                accountNumber: profile.account_number || ''
                            };
                        }
                        showAuthenticatedApp({
                            id: user.id,
                            name: profile.username || username,
                            email,
                            photo: profile.avatar_url || null,
                            isGuest: false,
                            isVerified,
                            kyc
                        }, walletBalance);
                        return;
                    } else {
                        // The server creates profiles with a zero wallet. A
                        // browser insert could otherwise choose its own balance.
                        const { data: ensuredBalance, error: ensureError } = await client.rpc('ensure_profile', {
                            p_username: username,
                            p_email: email
                        });
                        if (ensureError) throw ensureError;
                        walletBalance = Number(ensuredBalance || 0);
                        serverPracticeXp = 0;
                        serverPracticeXpClaimedOn = null;
                        showAuthenticatedApp({
                            id: user.id,
                            name: username,
                            email,
                            isGuest: false,
                            isVerified,
                            kyc
                        }, walletBalance);
                        return;
                    }
                } catch (e) {
                    console.warn('Supabase profile query fallback:', e);
                }
            }

            // Fallback to local profile if offline or table not yet created
            if (!user.id) {
                const users = readUsers();
                localUser = users.find(u => u.email.toLowerCase() === email) || null;
                walletBalance = localUser?.walletBalance ?? walletBalance;
                isVerified = Boolean(localUser?.isVerified ?? isVerified);
                kyc = localUser?.kyc ?? kyc;
            }

            showAuthenticatedApp({
                id: user.id || null,
                name: username,
                email,
                photo: localUser?.photo || null,
                isGuest: false,
                isVerified,
                kyc
            }, walletBalance);
        }

        function enterApp(user) {
            saveCurrentUserSession(user);
            userWalletBalance = Number(user.walletBalance || 0);
            activeUser.isVerified = Boolean(user.isVerified);
            activeUser.kyc = user.kyc || null;
            document.getElementById('greeting-username').innerText = activeUser.name;
            document.getElementById('profile-name').innerText = activeUser.name;
            document.getElementById('profile-email').innerText = activeUser.email;
            const initials = (activeUser.name || 'OZ').substring(0, 2).toUpperCase();
            document.getElementById('user-avatar-initial').innerText = initials;
            document.getElementById('profile-initial').innerText = initials;
            updateUserAvatarsUI();
            const statusLabel = document.getElementById('account-status-label');
            if (statusLabel) {
                if (activeUser.isGuest) {
                    statusLabel.textContent = 'Guest account';
                } else if (activeUser.isVerified) {
                    statusLabel.textContent = 'Verified · Real account';
                } else {
                    statusLabel.textContent = 'Real account (Unverified)';
                }
            }
            document.getElementById('view-welcome')?.classList.add('hidden');
            document.getElementById('view-auth').classList.add('hidden');
            document.getElementById('top-nav-bar').classList.remove('hidden');
            document.getElementById('bottom-nav').classList.remove('hidden');
            updateWalletDisplay();
            updateKycUI();
            switchTab('home');
            renderDashboardScores();
            renderActiveChallenges();
            renderProfileStats();
            loadProfileFollowCounts();
            setAuthStatus('');
            if (activeUser.id && !activeUser.isGuest) {
                // Reminder snoozes belong to ONE account; never inherit another
                // player's dismissals when accounts change on this device.
                if (duelReminderSnoozeOwner !== String(activeUser.id)) {
                    resetDuelReminderSnoozes(activeUser.id);
                    stopPoolTurnWatch();
                    const toast = document.getElementById('pool-turn-toast');
                    if (toast && !toast.classList.contains('hidden')) {
                        hidePoolTurnToast(toast, { remember: false });
                    }
                }
                void loadPracticeAccountData();
                void loadDuelNotifications().catch(error => {
                    console.warn('Could not load duel notifications:', error);
                });
                subscribePoolTurnNotifications();
                startUnplayedDuelReminderPolling();
            }
        }

        function showAuthScreen() {
            stopUnplayedDuelReminderPolling();
            stopPoolTurnWatch();
            document.getElementById('settings-modal')?.classList.add('hidden');
            document.getElementById('kyc-modal')?.classList.add('hidden');
            if (poolTurnNotificationsChannel) {
                const client = getSupabaseAuthClient();
                if (client) {
                    try { client.removeChannel(poolTurnNotificationsChannel); } catch (error) {
                        console.warn('Could not close the pool-turn notification channel:', error);
                    }
                }
                poolTurnNotificationsChannel = null;
            }
            activeUser = { name: 'Player_One', email: 'player@oddzone.local', isGuest: true, isVerified: false, kyc: null };
            remoteDuelNotifications = [];
            updateNotificationBadge();
            userWalletBalance = 0;
            serverPracticeXp = null;
            serverPracticeXpClaimedOn = null;
            serverPracticeScores = null;
            practiceDataLoadInProgress = false;
            practiceLeaderboardCache.clear();
            ['home', 'games', 'rewards', 'friends', 'wallet', 'profile'].forEach(tab => {
                document.getElementById(`view-${tab}`)?.classList.add('hidden');
            });
            document.getElementById('top-nav-bar')?.classList.add('hidden');
            document.getElementById('bottom-nav')?.classList.add('hidden');
            document.getElementById('view-welcome')?.classList.add('hidden');
            document.getElementById('view-auth')?.classList.remove('hidden');
        }

        async function initializeSupabaseAuth() {
            const client = getSupabaseAuthClient();
            if (!client) {
                restoreLocalSession();
                return;
            }
            client.auth.onAuthStateChange(async (event, session) => {
                if (session?.user) await syncUserProfile(session.user);
                else if (event === 'SIGNED_OUT') showAuthScreen();
            });
            try {
                const { data, error } = await client.auth.getSession();
                if (error) throw error;
                setAuthStatus('');
                if (data.session?.user) await syncUserProfile(data.session.user);
                else restoreLocalSession();
            } catch (error) {
                restoreLocalSession();
                if (!localStorage.getItem(STORAGE_KEYS.currentUser)) {
                    setAuthStatus(error.message || 'Cloud accounts unavailable. Use email login on this device.', true);
                }
            }
        }

        async function signInWithGoogle() {
            await signInWithProvider('google');
        }

        async function signInWithProvider(provider) {
            const client = getSupabaseAuthClient();
            if (!client) {
                setAuthStatus('Authentication service is not configured. Please check your Supabase settings.', true);
                return;
            }
            try {
                setAuthStatus('Connecting to Google sign-in...');
                const redirectUrl = (window.location.origin && window.location.origin !== 'null')
                    ? window.location.origin + window.location.pathname
                    : window.location.href.split('#')[0].split('?')[0];
                const { data, error } = await client.auth.signInWithOAuth({
                    provider: 'google',
                    options: {
                        redirectTo: redirectUrl,
                        skipBrowserRedirect: true
                    }
                });
                if (error) throw error;
                if (!data?.url) throw new Error('Supabase did not return a Google sign-in URL.');
                window.location.assign(data.url);
            } catch (error) {
                const message = error?.message || '';
                if (/unsupported provider|provider is not enabled/i.test(message)) {
                    setAuthStatus('Google sign-in is not enabled for this app yet. The site administrator must enable Google in Supabase Authentication settings and add the Google OAuth client credentials.', true);
                    return;
                }
                setAuthStatus(`Google Sign-In: ${message || 'Sign-in could not be started. Please try again.'}`, true);
            }
        }

        function saveCurrentUserSession(user) {
            // A guest is identified by BOTH the explicit flag and the reserved
            // @guest.oddzone.local email, so guest sessions saved before the
            // flag existed are still correctly treated as guests.
            const email = (user.email || 'player@oddzone.local').toLowerCase();
            activeUser = {
                id: user.id || null,
                name: user.name || (email ? email.split('@')[0] : 'Player'),
                email,
                photo: user.photo || getProfilePhoto({ id: user.id || null, email }),
                isGuest: Boolean(user.isGuest) || email.endsWith('@guest.oddzone.local'),
                isVerified: Boolean(user.isVerified),
                kyc: user.kyc || null
            };
            localStorage.setItem(STORAGE_KEYS.currentUser, JSON.stringify(activeUser));
            const navName = document.getElementById('nav-greeting-name');
            const friendInitials = document.getElementById('friend-initials');
            const friendName = document.getElementById('friend-invite-name');
            const initials = (activeUser.name || 'OZ').substring(0, 2).toUpperCase();
            if (navName) navName.innerText = activeUser.name;
            if (friendInitials) friendInitials.innerText = initials;
            if (friendName) friendName.innerText = `${activeUser.name}'s invite link`;
        }

        function readUsers() {
            try {
                const users = JSON.parse(localStorage.getItem(STORAGE_KEYS.users) || '[]');
                return Array.isArray(users) ? users : [];
            } catch (error) {
                return [];
            }
        }

        function writeUsers(users) {
            localStorage.setItem(STORAGE_KEYS.users, JSON.stringify(users));
        }

        async function hashPassword(password) {
            const data = new TextEncoder().encode(password);
            const digest = await crypto.subtle.digest('SHA-256', data);
            return Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, '0')).join('');
        }

        function restoreLocalSession() {
            try {
                const savedUser = JSON.parse(localStorage.getItem(STORAGE_KEYS.currentUser) || 'null');
                if (!savedUser?.email) return false;
                const foundUser = readUsers().find(user => user.email.toLowerCase() === savedUser.email.toLowerCase());
                enterApp(foundUser || savedUser);
                return true;
            } catch (error) {
                return false;
            }
        }

        function openWelcomeAuth(mode) {
            const wanted = mode === 'login' ? 'login' : 'signup';
            // Set the mode FIRST: switchAuthTab writes button labels and can
            // throw on a missing node, and the view swap must not depend on it.
            currentAuthMode = wanted;
            document.getElementById('view-welcome')?.classList.add('hidden');
            document.getElementById('view-auth')?.classList.remove('hidden');
            document.getElementById('main-scroll-area')?.scrollTo({ top: 0 });
            try {
                switchAuthTab(wanted);
            } catch (error) {
                // The view is already showing; a cosmetic tab failure must not
                // roll the navigation back or leave the click 'dead'.
                console.warn('Could not finish switching the auth tab:', error);
            }
        }

        function switchAuthTab(mode) {
            currentAuthMode = mode;
            const loginBtn = document.getElementById('tab-login-btn');
            const signupBtn = document.getElementById('tab-signup-btn');
            const nameField = document.getElementById('signup-name-field');
            const submitBtn = document.getElementById('auth-submit-btn');
            const passwordInput = document.getElementById('auth-password');

            // Password managers pick the wrong stored credential without this.
            if (passwordInput) {
                passwordInput.setAttribute('autocomplete', mode === 'signup' ? 'new-password' : 'current-password');
            }
            // Always start each tab with the password masked.
            setPasswordVisibility(false);

            if (mode === 'login') {
                loginBtn.className = "tab-active flex-1 py-3 rounded-full text-sm font-bold transition";
                signupBtn.className = "flex-1 py-3 rounded-full text-sm font-semibold text-slate-400 transition";
                nameField.classList.add('hidden');
                submitBtn.innerText = "LOG IN TO ACCOUNT";
                submitBtn.className = 'w-full rounded-2xl bg-gradient-to-r from-cyan-400 to-emerald-500 py-4 font-extrabold text-sm text-[#08110f] shadow-lg shadow-emerald-500/15 transition hover:brightness-105';
            } else {
                signupBtn.className = "tab-active flex-1 py-3 rounded-full text-sm font-bold transition";
                loginBtn.className = "flex-1 py-3 rounded-full text-sm font-semibold text-slate-400 transition";
                nameField.classList.remove('hidden');
                submitBtn.innerText = "CREATE ACCOUNT";
                submitBtn.className = 'w-full rounded-2xl bg-gradient-to-r from-brandPurple to-pink-600 py-4 font-extrabold text-sm text-white shadow-lg shadow-brandPurple/20 transition hover:brightness-105';
            }
        }

        let pendingSignupData = null;

        // Whether signup must confirm the email address with a 6-digit code.
        // Controlled by requireEmailVerification in supabase-config.js.
        function isEmailVerificationRequired() {
            return window.ODDZONE_CONFIG?.requireEmailVerification === true;
        }

        // ── PASSWORD VISIBILITY ───────────────────────────────────────────────
        function setPasswordVisibility(isVisible) {
            const input = document.getElementById('auth-password');
            if (!input) return;
            input.type = isVisible ? 'text' : 'password';
            const icon = document.getElementById('auth-password-toggle-icon');
            if (icon) icon.className = isVisible ? 'fa-solid fa-eye-slash text-sm' : 'fa-solid fa-eye text-sm';
            const btn = document.getElementById('auth-password-toggle');
            if (btn) {
                btn.setAttribute('aria-pressed', isVisible ? 'true' : 'false');
                btn.setAttribute('aria-label', isVisible ? 'Hide password' : 'Show password');
                btn.setAttribute('title', isVisible ? 'Hide password' : 'Show password');
            }
        }

        function togglePasswordVisibility() {
            const input = document.getElementById('auth-password');
            if (!input) return;
            setPasswordVisibility(input.type !== 'text');
        }

        function confirmSignupOtp() {
            const input = document.getElementById('signup-otp-input');
            const entered = (input?.value || '').trim().replace(/\D/g, '');
            if (!entered || entered.length !== 6) {
                setAuthStatus('Please enter the 6-digit verification code.', true);
                return;
            }
            if (!pendingSignupData) {
                setAuthStatus('No pending registration found. Please sign up again.', true);
                cancelSignupOtp();
                return;
            }
            if (isOtpExpired(pendingSignupData)) {
                setAuthStatus('That code has expired. Tap "Resend Code" to get a new one.', true);
                return;
            }
            if (!pendingSignupData.otp) {
                // The first send failed, so no valid code exists yet.
                setAuthStatus('No code has been sent yet. Tap "Resend Code" to email you one.', true);
                return;
            }

            // Constant-time-ish compare so a wrong code leaks no timing signal.
            const expected = String(pendingSignupData.otp);
            let mismatch = expected.length !== entered.length;
            for (let i = 0; i < Math.max(expected.length, entered.length); i++) {
                if (expected[i] !== entered[i]) mismatch = true;
            }
            if (mismatch) {
                pendingSignupData.attempts = (pendingSignupData.attempts || 0) + 1;
                const left = OTP_MAX_ATTEMPTS - pendingSignupData.attempts;
                if (left <= 0) {
                    setAuthStatus('Too many incorrect attempts. Tap "Resend Code" for a fresh code.', true);
                    cancelSignupOtp();
                    return;
                }
                setAuthStatus(`Incorrect verification code. ${left} attempt${left === 1 ? '' : 's'} left.`, true);
                return;
            }

            createSignedUpAccount(pendingSignupData);
        }

        // Creates the account and drops the user straight into the app.
        // Shared by the verification-code path and the direct sign-up path so
        // both produce exactly the same account.
        function createSignedUpAccount(signup) {
            const users = readUsers();
            if (users.some(user => user.email.toLowerCase() === signup.email)) {
                setAuthStatus('That email already has an account. Log in instead.', true);
                cancelSignupOtp();
                switchAuthTab('login');
                return;
            }

            const newUser = {
                name: signup.username,
                email: signup.email,
                passwordHash: signup.passwordHash,
                walletBalance: 0,
                isVerified: false,
                emailVerified: true,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
            };
            users.push(newUser);
            writeUsers(users);

            // Welcome email — after the account exists, and never blocking.
            const welcomeEmail = signup.email;
            const welcomeName = signup.username;

            // Attempt to sync to Supabase if client is ready
            const supabaseClient = getSupabaseAuthClient();
            if (supabaseClient) {
                supabaseClient.auth.signUp({
                    email: signup.email,
                    password: signup.password,
                    options: { data: { username: signup.username } }
                }).then(({ data }) => {
                    if (data?.session?.user) {
                        showAuthenticatedApp(data.session.user, 0);
                    }
                }).catch(() => {});
            }

            cancelSignupOtp();
            enterApp(newUser);

            sendWelcomeEmail(welcomeEmail, welcomeName);
        }

        async function resendSignupOtp() {
            if (!pendingSignupData) return;
            const resendBtn = document.getElementById('otp-resend-btn');

            // Rate limit so the mail service isn't hammered by a stuck user.
            const sinceLast = Date.now() - (pendingSignupData.lastSentAt || 0);
            if (pendingSignupData.lastSentAt && sinceLast < OTP_RESEND_COOLDOWN_MS) {
                const wait = Math.ceil((OTP_RESEND_COOLDOWN_MS - sinceLast) / 1000);
                setAuthStatus(`Please wait ${wait}s before requesting another code.`, true);
                return;
            }

            if (resendBtn) {
                resendBtn.textContent = 'Sending…';
                resendBtn.disabled = true;
            }

            const newCode = generateOtpCode();
            const result = await sendOtpEmail(pendingSignupData.email, newCode, pendingSignupData.username);

            if (resendBtn) {
                resendBtn.disabled = false;
                resendBtn.textContent = 'Resend Code';
            }

            if (!result.sent) {
                setAuthStatus(otpDeliveryErrorMessage(result.reason, result.detail), true);
                return;
            }

            pendingSignupData.otp = newCode;
            pendingSignupData.timestamp = Date.now();
            pendingSignupData.attempts = 0;
            pendingSignupData.lastSentAt = Date.now();
            setAuthStatus(`✉️ New code sent to ${pendingSignupData.email}. It expires in 15 minutes.`);
        }

        function otpDeliveryErrorMessage(reason, detail) {
            if (reason === 'not_configured') {
                return '❌ Email delivery is not set up yet, so no code could be sent. An administrator needs to add their EmailJS keys in supabase-config.js.';
            }
            if (reason === 'sdk_missing') {
                return '❌ The email service failed to load. Check your connection and try again.';
            }
            if (reason === 'send_failed' && detail) {
                // A monthly quota is the common case and "try again" never
                // helps, so say what is actually wrong.
                if (detail.kind === 'quota') {
                    return '❌ The monthly email sending limit for this site has been reached, so no code could be sent. Please try again later.';
                }
                if (detail.kind === 'bad_template') {
                    return '❌ The verification email template could not be found. Please contact support.';
                }
                if (detail.kind === 'bad_service') {
                    return '❌ The email service could not be reached. Please contact support.';
                }
                if (detail.kind === 'origin') {
                    return '❌ Emails are not permitted from this site address yet. Please contact support.';
                }
                if (detail.kind === 'rate') {
                    return '❌ Too many emails were requested in a short time. Please wait a minute and try again.';
                }
                if (detail.kind === 'network') {
                    return '❌ Could not reach the email service. Check your internet connection, or disable any ad-blocker/privacy extension, then try again.';
                }
                // Stop hiding the reason: an unrecognised rejection is exactly
                // when the raw text is needed most.
                console.warn('[OddZone] Unrecognised EmailJS error:', detail);
                return `❌ Email service error${detail.status ? ` (${detail.status})` : ''}: ${detail.text || 'unknown reason'}`;
            }
            return '❌ We could not send the code right now. Please wait a moment and tap "Resend Code".';
        }


        // Moves the user onto the code screen. Shown both on success and on a
        // failed send, so "Resend Code" is always reachable.
        function showSignupOtpScreen(email) {
            const authForm = document.querySelector('#view-auth form');
            if (authForm) authForm.classList.add('hidden');
            const otpContainer = document.getElementById('signup-otp-container');
            const targetEmailEl = document.getElementById('otp-target-email');
            if (targetEmailEl) targetEmailEl.textContent = email;
            if (otpContainer) otpContainer.classList.remove('hidden');
            const otpInput = document.getElementById('signup-otp-input');
            if (otpInput) { otpInput.value = ''; otpInput.focus(); }
            const resendBtn = document.getElementById('otp-resend-btn');
            if (resendBtn) { resendBtn.textContent = 'Resend Code'; resendBtn.disabled = false; }
        }

        function cancelSignupOtp() {
            pendingSignupData = null;
            document.getElementById('signup-otp-container')?.classList.add('hidden');
            const authForm = document.querySelector('#view-auth form');
            if (authForm) authForm.classList.remove('hidden');
            const submitBtn = document.getElementById('auth-submit-btn');
            if (submitBtn) submitBtn.disabled = false;
            const resendBtn = document.getElementById('otp-resend-btn');
            if (resendBtn) { resendBtn.textContent = 'Resend Code'; resendBtn.disabled = false; }
            setAuthStatus('');
        }

        async function handleAuthSubmit(e) {
            e.preventDefault();
            const email = document.getElementById('auth-email').value.trim().toLowerCase();
            const password = document.getElementById('auth-password').value;
            const submitBtn = document.getElementById('auth-submit-btn');
            if (!email || !password) {
                setAuthStatus('Enter your email and password.', true);
                return;
            }
            if (password.length < 8) {
                setAuthStatus('Password must be at least 8 characters.', true);
                return;
            }

            const supabaseClient = getSupabaseAuthClient();
            if (submitBtn) submitBtn.disabled = true;

            try {
                if (currentAuthMode === 'signup') {
                    const username = document.getElementById('auth-username').value.trim();
                    if (!username || username.length < 3) {
                        setAuthStatus('Choose a username with at least 3 characters.', true);
                        if (submitBtn) submitBtn.disabled = false;
                        return;
                    }
                    const users = readUsers();
                    if (users.some(user => user.email.toLowerCase() === email)) {
                        setAuthStatus('That email already has an account. Log in instead.', true);
                        if (submitBtn) submitBtn.disabled = false;
                        switchAuthTab('login');
                        return;
                    }

                    const passwordHash = await hashPassword(password);

                    // Email verification is optional (see requireEmailVerification
                    // in supabase-config.js). When off, the account is created
                    // straight away so a flaky mail provider can never block
                    // someone from registering.
                    const needsCode = isEmailVerificationRequired();

                    if (!needsCode) {
                        createSignedUpAccount({ username, email, password, passwordHash });
                        if (submitBtn) submitBtn.disabled = false;
                        return;
                    }

                    const otpCode = generateOtpCode();

                    // Keep the pending details before sending. If the send
                    // fails, the user needs a way to retry from the code
                    // screen, and "Resend Code" reads from this.
                    pendingSignupData = {
                        username,
                        email,
                        password,
                        passwordHash,
                        otp: otpCode,
                        timestamp: Date.now(),
                        // Not yet sent, so no resend cooldown should apply.
                        lastSentAt: 0,
                        attempts: 0
                    };

                    // Only move to the code screen once a code has actually gone out.
                    if (submitBtn) {
                        submitBtn.disabled = true;
                        submitBtn.innerHTML = '<i class="fa-solid fa-paper-plane text-xs"></i><span>SENDING CODE…</span>';
                    }
                    const delivery = await sendOtpEmail(email, otpCode, username);
                    if (submitBtn) {
                        submitBtn.disabled = false;
                        submitBtn.innerText = 'CREATE ACCOUNT';
                    }
                    if (!delivery.sent) {
                        // Go to the code screen anyway so the user has the
                        // Resend button. Showing the error and returning to the
                        // form left them with no way to retry at all.
                        showSignupOtpScreen(email);
                        pendingSignupData.otp = null;
                        setAuthStatus(otpDeliveryErrorMessage(delivery.reason, delivery.detail), true);
                        return;
                    }

                    pendingSignupData.lastSentAt = Date.now();
                    showSignupOtpScreen(email);

                    // Send real email OTP via EmailJS or Supabase
                    setAuthStatus(`✉️ Verification code sent to ${email}. Check your inbox (and spam folder). It expires in 15 minutes.`);
                    if (submitBtn) submitBtn.disabled = false;
                    return;
                }

                // LOGIN FLOW
                setAuthStatus('Signing you in…');
                if (supabaseClient) {
                    try {
                        const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
                        if (!error && data.session?.user) {
                            showAuthenticatedApp(data.session.user, 0);
                            return;
                        }
                    } catch (e) {}
                }

                const users = readUsers();
                const passwordHash = await hashPassword(password);
                const foundUser = users.find(user => user.email.toLowerCase() === email);
                const passwordMatches = foundUser && (
                    foundUser.passwordHash === passwordHash ||
                    foundUser.password === password
                );
                if (!foundUser || !passwordMatches) {
                    setAuthStatus('Incorrect email or password.', true);
                    return;
                }
                if (!foundUser.passwordHash) {
                    foundUser.passwordHash = passwordHash;
                    delete foundUser.password;
                    foundUser.updatedAt = new Date().toISOString();
                    writeUsers(users);
                }
                enterApp(foundUser);
            } catch (error) {
                setAuthStatus(error.message || 'Unable to complete sign-in.', true);
            } finally {
                if (submitBtn) submitBtn.disabled = false;
            }
        }

        async function sendPasswordReset() {
            const email = document.getElementById('auth-email').value.trim().toLowerCase();
            const password = document.getElementById('auth-password').value;
            if (!email) {
                setAuthStatus('Enter the email for your account first.', true);
                return;
            }
            const supabaseClient = getSupabaseAuthClient();
            if (supabaseClient) {
                try {
                    const redirectUrl = (window.location.origin && window.location.origin !== 'null') ? window.location.origin : window.location.href;
                    const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
                        redirectTo: redirectUrl
                    });
                    if (error) throw error;
                    setAuthStatus('Password reset email sent if that account exists.');
                } catch (error) {
                    setAuthStatus(error.message || 'Unable to send a reset email.', true);
                }
                return;
            }
            if (password.length < 8) {
                setAuthStatus('Type a new password of at least 8 characters, then tap Forgot again.', true);
                return;
            }
            const users = readUsers();
            const userIndex = users.findIndex(user => user.email.toLowerCase() === email);
            if (userIndex < 0) {
                setAuthStatus('No local account found for that email. Sign up instead.', true);
                return;
            }
            users[userIndex].passwordHash = await hashPassword(password);
            delete users[userIndex].password;
            users[userIndex].updatedAt = new Date().toISOString();
            writeUsers(users);
            setAuthStatus('Password updated. You can log in now.');
            switchAuthTab('login');
        }

        function switchTab(tabName) {
            const tabs = ['home', 'games', 'rewards', 'friends', 'wallet', 'profile', 'settings'];
            tabs.forEach(t => {
                const view = document.getElementById(`view-${t}`);
                const nav = document.getElementById(`nav-${t}`);
                if (view) view.classList.add('hidden');
                if (nav) nav.classList.toggle('is-active', t === tabName);
            });

            const selectedView = document.getElementById(`view-${tabName}`);
            if (selectedView) selectedView.classList.remove('hidden');
            if (tabName === 'profile') {
                renderProfileStats();
                loadProfileFollowCounts();
            }
            if (tabName === 'settings') {
                // Settings is a tab now: fill it with current values on entry,
                // exactly like the other primary tabs refresh themselves.
                refreshSettingsTab();
            }
            if (tabName === 'games') renderGameCards();
            if (tabName === 'wallet') {
                renderWalletTransactions();
                refreshWalletFromServer();
            }
            if (tabName === 'home') {
                renderHomePopularGames();
                renderHomeFeed();
                renderDashboardScores();
                renderWithdrawalTicker();
                renderActiveChallenges();
            }

            // Coming back to a screen should show current data, not whatever
            // happened to be there when it was left. The live socket keeps
            // things current while the screen is open; this closes the gap for
            // anything that changed while the player was on another tab.
            if (typeof fetchLiveFeed === 'function' && ['home', 'games', 'wallet'].includes(tabName)) {
                fetchLiveFeed().then(() => {
                    if (tabName === 'home' && typeof renderHomeFeed === 'function') renderHomeFeed();
                }).catch(() => {});
            }
            if (typeof loadPendingBets === 'function' && ['home', 'games'].includes(tabName)) {
                loadPendingBets();
            }
        }

        function openDepositModal() {
            document.getElementById('deposit-modal').classList.remove('hidden');
            setDepositAmount(1000);
            updatePendingDepositUI();
        }
        function closeDepositModal() {
            document.getElementById('deposit-modal').classList.add('hidden');
            const msgEl = document.getElementById('deposit-status-msg');
            if (msgEl) msgEl.textContent = '';
        }
        function setDepositAmount(amount) {
            const input = document.getElementById('custom-deposit-input');
            if (input) input.value = amount;
            // Update active button state
            document.querySelectorAll('.deposit-amount-btn').forEach(btn => {
                const isActive = Number(btn.dataset.amount) === Number(amount);
                btn.classList.toggle('border-accentGreen', isActive);
                btn.classList.toggle('text-accentGreen', isActive);
                btn.classList.toggle('border-white/10', !isActive);
            });
            const label = document.getElementById('deposit-pay-label');
            if (label) label.textContent = `Pay ₦${Number(amount).toLocaleString()} via Paystack`;
        }
        function onCustomDepositChange(value) {
            const amount = Number(value) || 0;
            document.querySelectorAll('.deposit-amount-btn').forEach(btn => {
                btn.classList.remove('border-accentGreen', 'text-accentGreen');
                btn.classList.add('border-white/10');
            });
            const label = document.getElementById('deposit-pay-label');
            if (label) label.textContent = amount > 0 ? `Pay ₦${amount.toLocaleString()} via Paystack` : 'Pay via Paystack';
            updatePendingDepositUI();
        }

        // Ask the server to confirm a Paystack payment and credit the wallet.
        //
        // Resolves with the naira amount that was actually credited, or throws
        // with a message safe to show the player. The balance is never changed
        // here — only verify-deposit (which checks the funds against Paystack)
        // is allowed to move money.
        //
        // Every failure is classified before it is shown. "Network error" used
        // to be the answer for a wrong anon key, an undeployed function, an
        // expired JWT and a dead connection alike, which made the message
        // useless for both the player and whoever has to debug it.
        const DEPOSIT_VERIFY_TIMEOUT_MS = 20000;

        function depositVerifyError(message, code, status) {
            const err = new Error(message);
            err.code = code;
            err.status = status || 0;
            return err;
        }

        // One fetch with an AbortController. A payment confirmation that hangs
        // forever is indistinguishable from a crash to the player, and on a
        // flaky mobile connection it is the most likely failure of all.
        async function postDepositVerification(url, options, timeoutMs) {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), timeoutMs);
            try {
                return await fetch(url, { ...options, signal: controller.signal });
            } finally {
                clearTimeout(timer);
            }
        }

        async function verifyDepositWithServer(reference, expectedAmount) {
            const client = getSupabaseAuthClient();
            if (!client) {
                throw depositVerifyError('Could not reach the server. Check your connection and try again.', 'config');
            }

            let token = '';
            try {
                const { data: sessionData } = await client.auth.getSession();
                token = sessionData?.session?.access_token || '';
            } catch (e) {
                throw depositVerifyError('Could not read your session. Please log in again.', 'session');
            }
            if (!token) {
                throw depositVerifyError('Your session expired. Please log in again.', 'auth', 401);
            }

            const baseUrl = (window.ODDZONE_CONFIG?.supabase?.url)
                || 'https://csrfrzzpduhhzldirdfi.supabase.co';
            const anonKey = window.ODDZONE_CONFIG?.supabase?.anonKey || '';
            const url = `${baseUrl.replace(/\/$/, '')}/functions/v1/verify-deposit`;
            const requestOptions = {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`,
                    'apikey': anonKey
                },
                body: JSON.stringify({ reference, amount: expectedAmount })
            };

            // A dropped connection is worth one automatic retry: the reference
            // is idempotent server-side, so re-sending it can never double-credit.
            let response;
            let lastTransportError = null;
            for (let attempt = 1; attempt <= 2; attempt++) {
                try {
                    response = await postDepositVerification(url, requestOptions, DEPOSIT_VERIFY_TIMEOUT_MS);
                    break;
                } catch (e) {
                    lastTransportError = e;
                    const aborted = e?.name === 'AbortError';
                    console.warn(`[OddZone] Deposit verify attempt ${attempt} failed:`, aborted ? 'timeout' : e?.message || e);
                    if (attempt === 1) await new Promise(r => setTimeout(r, 1200));
                }
            }

            if (!response) {
                const aborted = lastTransportError?.name === 'AbortError';
                throw depositVerifyError(
                    aborted
                        ? 'The payment confirmation timed out. Your card was not charged again — check your transaction history before retrying.'
                        : 'Network error while confirming your payment. Check your connection and try again.',
                    aborted ? 'timeout' : 'network'
                );
            }

            let body = {};
            let rawText = '';
            try {
                rawText = await response.text();
                body = rawText ? JSON.parse(rawText) : {};
            } catch (e) {
                // A non-JSON body is a real diagnostic, not noise: it is what an
                // HTML 404 (function not deployed) or a proxy error page looks like.
                console.warn('[OddZone] Deposit verify returned a non-JSON body:', rawText.slice(0, 200));
            }

            if (!response.ok) {
                if (response.status === 404) {
                    throw depositVerifyError(
                        'Payment confirmation is not available on the server yet. Your money is safe with Paystack — contact support with your reference.',
                        'not_deployed',
                        404
                    );
                }
                if (response.status === 401 || response.status === 403) {
                    throw depositVerifyError('Your session expired. Please log in again.', 'auth', response.status);
                }
                if (response.status === 402) {
                    throw depositVerifyError('Paystack has not confirmed this payment yet. Wait a few seconds and try again.', 'pending', 402);
                }
                if (response.status === 409) {
                    throw depositVerifyError('This payment has already been credited to your wallet.', 'duplicate', 409);
                }
                if (response.status >= 500) {
                    throw depositVerifyError('The payment service is having trouble right now. Please try again shortly.', 'server', response.status);
                }
                throw depositVerifyError(body?.error || 'We could not confirm this payment yet.', 'rejected', response.status);
            }

            const credited = Number(body.credited || 0);
            if (!Number.isFinite(credited) || credited <= 0) {
                throw depositVerifyError('The server did not report a credited amount. Your balance is unchanged.', 'bad_response', response.status);
            }
            return credited;
        }

        function pendingDepositStorageKey() {
            const userKey = activeUser?.id || activeUser?.email?.toLowerCase();
            return userKey ? `oddzone-pending-deposit:${userKey}` : '';
        }

        function getPendingDeposit() {
            const key = pendingDepositStorageKey();
            if (!key) return null;
            try {
                const pending = JSON.parse(localStorage.getItem(key) || 'null');
                return pending && typeof pending.reference === 'string'
                    && (pending.amount === null || (Number.isFinite(Number(pending.amount)) && Number(pending.amount) > 0))
                    ? pending
                    : null;
            } catch (error) {
                console.warn('[OddZone] Could not read pending deposit:', error);
                return null;
            }
        }

        function savePendingDeposit(reference, amount) {
            const key = pendingDepositStorageKey();
            if (!key) return;
            try {
                localStorage.setItem(key, JSON.stringify({ reference, amount: amount == null ? null : Number(amount) }));
            } catch (error) {
                console.warn('[OddZone] Could not save pending deposit:', error);
            }
        }

        function clearPendingDeposit() {
            const key = pendingDepositStorageKey();
            if (!key) return;
            localStorage.removeItem(key);
        }

        function setDepositStatus(message, isError = false) {
            const msgEl = document.getElementById('deposit-status-msg');
            if (msgEl) {
                msgEl.textContent = message;
                msgEl.style.color = isError ? '#f87171' : '#86efac';
            }
        }

        function updatePendingDepositUI() {
            const pending = getPendingDeposit();
            const payLabel = document.getElementById('deposit-pay-label');
            if (payLabel) {
                payLabel.textContent = pending
                    ? 'Retry payment confirmation'
                    : `Pay ₦${Number(document.getElementById('custom-deposit-input')?.value || 0).toLocaleString()} via Paystack`;
            }
        }

        async function retryPendingDepositConfirmation() {
            const pending = getPendingDeposit();
            if (!pending) {
                updatePendingDepositUI();
                return;
            }
            const payButton = document.getElementById('btn-paystack-deposit');
            if (payButton) payButton.disabled = true;
            setDepositStatus(`Checking payment ${pending.reference}…`);
            try {
                const expectedAmount = pending.amount == null ? null : Number(pending.amount);
                const credited = await verifyDepositWithServer(pending.reference, expectedAmount);
                clearPendingDeposit();
                updatePendingDepositUI();
                refreshWalletFromServer();
                const transactions = JSON.parse(localStorage.getItem(STORAGE_KEYS.transactions) || '[]');
                if (!transactions.some(transaction => transaction.reference === pending.reference)) {
                    transactions.unshift({
                        title: 'Deposit via Paystack',
                        type: 'deposit',
                        amount: credited,
                        detail: new Date().toLocaleString(),
                        reference: pending.reference
                    });
                    localStorage.setItem(STORAGE_KEYS.transactions, JSON.stringify(transactions.slice(0, 100)));
                }
                setDepositStatus(`₦${credited.toLocaleString()} deposit confirmed.`);
                setTimeout(() => closeDepositModal(), 2000);
            } catch (err) {
                console.warn('[OddZone] Deposit verification failed:', err?.code || '', err?.status || '', err);
                setDepositStatus(
                    `${err?.message || 'We could not confirm this payment yet.'} Tap the Paystack button to retry this same payment. Reference: ${pending.reference}`,
                    true
                );
            } finally {
                if (payButton) payButton.disabled = false;
            }
        }

        function processPaystackDeposit() {
            if (getPendingDeposit()) {
                retryPendingDepositConfirmation();
                return;
            }
            const PAYSTACK_PUBLIC_KEY = window.ODDZONE_CONFIG?.paystack?.publicKey
                || 'pk_test_2266fed5ac96b7e91b9bbef5f500be972f4992e3';
            const amountNaira = Number(document.getElementById('custom-deposit-input')?.value || 0);
            const msgEl = document.getElementById('deposit-status-msg');
            function setDepMsg(text, isErr) {
                if (msgEl) { msgEl.textContent = text; msgEl.style.color = isErr ? '#f87171' : '#86efac'; }
            }
            if (!amountNaira || amountNaira < 100) {
                setDepMsg('Minimum deposit is ₦100.', true); return;
            }
            if (activeUser.isGuest) {
                setDepMsg('Log in to deposit real money.', true); return;
            }
            if (typeof PaystackPop === 'undefined') {
                setDepMsg('Paystack is not loaded. Check your internet connection.', true); return;
            }
            const ref = 'ODZ-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8).toUpperCase();
            const handler = PaystackPop.setup({
                key: PAYSTACK_PUBLIC_KEY,
                email: activeUser.email,
                amount: Math.round(amountNaira) * 100, // kobo
                currency: 'NGN',
                ref,
                metadata: { user_id: activeUser.id || '', custom_fields: [{ display_name: 'Username', variable_name: 'username', value: activeUser.name }] },
                callback(response) {
                    setDepMsg('Payment received. Verifying with Paystack…');

                    // The wallet is credited by the verify-deposit edge
                    // function, which asks Paystack whether the money actually
                    // arrived before touching the balance. It used to be
                    // credited right here from `amountNaira`, a value the
                    // player fully controls — opening DevTools and firing this
                    // callback minted any balance they liked.
                    savePendingDeposit(response.reference, amountNaira);
                    updatePendingDepositUI();
                    retryPendingDepositConfirmation();
                },
                onClose() {
                    setDepMsg('Payment window closed. No charge was made.', true);
                }
            });
            handler.openIframe();
        }

        function updateWalletDisplay() {
            const topBal = document.getElementById('wallet-balance');
            if (topBal) topBal.innerText = `₦${userWalletBalance.toLocaleString()}`;
            const largeBal = document.getElementById('wallet-display-large');
            if (largeBal) largeBal.innerText = `₦${userWalletBalance.toLocaleString()}`;
            const homeBalance = document.getElementById('wallet-home-balance');
            if (homeBalance) homeBalance.innerText = `₦${userWalletBalance.toLocaleString()}`;
            localStorage.setItem(STORAGE_KEYS.walletBalance, String(userWalletBalance));
            if (activeUser?.email) {
                const users = readUsers();
                const userIndex = users.findIndex(user => user.email.toLowerCase() === activeUser.email.toLowerCase());
                if (userIndex >= 0) {
                    users[userIndex].walletBalance = userWalletBalance;
                    writeUsers(users);
                }
            }
            updatePracticeRewardDisplay();
            renderWalletTransactions();
        }

        // Re-read the authoritative balance from the server.
        //
        // The server now owns the number (open_duel / settle_duel /
        // record_deposit all move money in Postgres), so after any of those
        // the local value is a guess that can drift. This pulls the truth back
        // down. For a signed-in user the server value wins; a guest has no
        // account, so the local value is all there is.
        async function refreshWalletFromServer() {
            const client = getSupabaseAuthClient();
            if (!client || !activeUser || activeUser.isGuest || !activeUser.id) {
                updateWalletDisplay();
                return userWalletBalance;
            }
            try {
                const { data, error } = await client.rpc('wallet_balance');
                if (error) throw error;
                const serverBalance = Number(data);
                if (Number.isFinite(serverBalance)) {
                    userWalletBalance = serverBalance;
                    updateWalletDisplay();
                }
            } catch (e) {
                // Keep the current value rather than flashing a wrong one.
                console.warn('Could not refresh wallet from server:', e);
            }
            return userWalletBalance;
        }

        let kycTriggerOrigin = 'profile';
        let payoutEditOnly = false;

        function updateKycUI() {
            const badge = document.getElementById('profile-kyc-badge');
            const icon = document.getElementById('profile-kyc-icon');
            const desc = document.getElementById('profile-kyc-desc');
            const btn = document.getElementById('profile-kyc-btn');
            const statusLabel = document.getElementById('account-status-label');

            const isVerified = Boolean(activeUser?.isVerified);
            const hasVerifiedLegalName = Boolean(
                activeUser?.kyc?.legalName && activeUser?.kyc?.legalNameVerifiedAt
            );
            if (isVerified) {
                if (badge) {
                    badge.className = 'text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300';
                    badge.textContent = 'Verified ✅';
                }
                if (icon) {
                    icon.className = 'fa-solid fa-circle-check text-accentGreen';
                }
                if (desc) {
                    const idLabel = activeUser.kyc?.type ? activeUser.kyc.type.toUpperCase() : 'BVN';
                    const masked = activeUser.kyc?.idMasked || '***';
                    desc.textContent = hasVerifiedLegalName
                        ? `Smile ID confirmed your identity and legal name (${masked}).`
                        : `Identity is verified (${masked}), but a provider-verified legal name is needed before withdrawals. Refresh verification details.`;
                }
                if (btn) {
                    btn.textContent = hasVerifiedLegalName ? 'View Identity Details' : 'Refresh Verification Details';
                    btn.className = 'mt-1 w-full rounded-xl border border-white/10 bg-white/5 py-2.5 text-xs font-bold text-slate-300 hover:bg-white/10 transition';
                }
                if (statusLabel && !activeUser.isGuest) {
                    statusLabel.textContent = 'Verified · Real account';
                }
            } else {
                if (badge) {
                    badge.className = 'text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-400/15 text-amber-300';
                    badge.textContent = 'Unverified';
                }
                if (icon) {
                    icon.className = 'fa-solid fa-triangle-exclamation text-amber-400';
                }
                if (desc) {
                    desc.textContent = 'Complete a live selfie and BVN or NIN check to verify your identity.';
                }
                if (btn) {
                    btn.textContent = 'Verify Identity';
                    btn.className = 'mt-1 w-full rounded-xl bg-cyan-500/15 py-2.5 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25 transition';
                }
                if (statusLabel && !activeUser.isGuest) {
                    statusLabel.textContent = 'Real account (Unverified)';
                }
            }

            const setBadge = document.getElementById('settings-kyc-badge');
            const setDesc = document.getElementById('settings-kyc-desc');
            const setBtn = document.getElementById('settings-kyc-btn');
            if (isVerified) {
                if (setBadge) {
                    setBadge.className = 'text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300';
                    setBadge.textContent = 'Verified ✅';
                }
                if (setDesc) {
                    const idLabel = activeUser.kyc?.type ? activeUser.kyc.type.toUpperCase() : 'BVN';
                    const masked = activeUser.kyc?.idMasked || '***';
                    setDesc.textContent = hasVerifiedLegalName
                        ? `Smile ID confirmed your identity and legal name (${masked}).`
                        : `Identity verified (${masked}); refresh details to confirm your legal name for withdrawals.`;
                }
                if (setBtn) {
                    setBtn.textContent = hasVerifiedLegalName ? 'View Identity Details' : 'Refresh Verification Details';
                    setBtn.className = 'w-full rounded-xl border border-white/10 bg-white/5 py-2.5 text-xs font-bold text-slate-300 hover:bg-white/10 transition';
                }
            } else {
                if (setBadge) {
                    setBadge.className = 'text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-400/15 text-amber-300';
                    setBadge.textContent = 'Unverified';
                }
                if (setDesc) {
                    setDesc.textContent = 'Complete a live selfie and BVN or NIN check to verify your identity.';
                }
                if (setBtn) {
                    setBtn.textContent = 'Verify Identity';
                    setBtn.className = 'w-full rounded-xl bg-cyan-500/15 py-2.5 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25 transition';
                }
            }
        }

        function openKycModal(origin = 'profile') {
            kycTriggerOrigin = origin;
            payoutEditOnly = false;
            setKycVerificationLoading(false);
            updateKycIdNumberPrompt();
            const modal = document.getElementById('kyc-modal');
            const verifiedView = document.getElementById('kyc-verified-view');
            const formView = document.getElementById('kyc-form');
            const subtitle = document.getElementById('kyc-modal-subtitle');
            const statusMsg = document.getElementById('kyc-status-msg');
            document.getElementById('kyc-biometric-instructions')?.classList.remove('hidden');
            document.getElementById('kyc-biometric-disclaimer')?.classList.remove('hidden');
            if (statusMsg) statusMsg.textContent = '';
            loadPaystackBankOptions(activeUser.kyc?.bankCode || '').catch(error => {
                console.error('Could not load Nigerian bank list:', error);
                if (statusMsg) statusMsg.textContent = error?.message || 'Could not load the bank list.';
            });
            const hasVerifiedLegalName = Boolean(
                activeUser.kyc?.legalName && activeUser.kyc?.legalNameVerifiedAt
            );
            if (activeUser.isVerified && hasVerifiedLegalName) {
                if (verifiedView) verifiedView.classList.remove('hidden');
                if (formView) formView.classList.add('hidden');
                const det = document.getElementById('kyc-verified-details');
                if (det) {
                    const idLabel = activeUser.kyc?.type ? activeUser.kyc.type.toUpperCase() : 'BVN';
                    det.textContent = `${idLabel}: ${activeUser.kyc?.idMasked || '***'} | Name: ${activeUser.kyc?.name || activeUser.name}`;
                }
            } else {
                if (verifiedView) verifiedView.classList.add('hidden');
                if (formView) formView.classList.remove('hidden');
                if (activeUser.isVerified && subtitle) {
                    subtitle.textContent = 'Your identity was verified, but a provider-verified legal name is still needed. Complete the Smile ID biometric check so withdrawals can be matched to your identity record.';
                } else if (origin === 'withdrawal' && subtitle) {
                    subtitle.textContent = 'Identity verification is required. Complete the biometric BVN or NIN check before submitting a withdrawal request.';
                } else if (subtitle) {
                    subtitle.textContent = 'Verify your identity with a live selfie and your BVN or NIN.';
                }
            }
            if (modal) modal.classList.remove('hidden');
        }

        function editKycPayoutAccount() {
            payoutEditOnly = true;
            document.getElementById('kyc-verified-view')?.classList.add('hidden');
            document.getElementById('kyc-form')?.classList.remove('hidden');
            document.getElementById('kyc-biometric-instructions')?.classList.add('hidden');
            document.getElementById('kyc-biometric-disclaimer')?.classList.add('hidden');
            const bankSelect = document.getElementById('kyc-bank-select');
            const accountInput = document.getElementById('kyc-account-input');
            if (bankSelect && activeUser.kyc?.bankCode) {
                const bankOption = Array.from(bankSelect.options)
                    .find(option => option.value.startsWith(`${activeUser.kyc.bankCode}|`));
                if (bankOption) bankSelect.value = bankOption.value;
            }
            if (accountInput) accountInput.value = activeUser.kyc?.accountNumber || '';
            if (accountInput?.value && bankSelect?.value) resolveKycAccountName();
            setKycButtonBusy(false, 'SAVE BANK ACCOUNT');
            setKycStatus('Choose a bank account whose holder name matches your verified identity.');
        }

        function closeKycModal() {
            setKycVerificationLoading(false);
            document.getElementById('kyc-modal')?.classList.add('hidden');
            ['kyc-id-number', 'kyc-first-name', 'kyc-last-name'].forEach(id => {
                const input = document.getElementById(id);
                if (input) input.value = '';
            });
            const consent = document.getElementById('kyc-data-consent');
            if (consent) consent.checked = false;
        }

        // Resolves the registered account holder name for a NUBAN account.
        // The Paystack secret key never reaches the browser: the lookup goes
        // through the 'verify-identity' edge function, which holds the secret.
        // Distinguishes why a lookup failed so the UI can say something useful:
        //   { success: true,  account_name }
        //   { success: false, reason: 'rejected'   }  provider said no / bad accoun
        //   { success: false, reason: 'quota'     }  provider rate/quota limi
        //   { success: false, reason: 'auth'      }  session missing/expired
        //   { success: false, reason: 'not_deployed' } function is not published
        //   { success: false, reason: 'unreachable'}  network or config failure
        //
        // The 400/422 body Paystack returns for an unresolvable account is a
        // perfectly normal answer, so it must be told apart from a transpor
        // failure. supabase-js surfaces every non-2xx as an error whose
        // context holds the real Response; without reading it, a wrong accoun
        // number and a dead network look identical.
        async function fetchLivePaystackAccountName(bankCode, accountNumber) {
            const cleanCode = String(bankCode || '').split('|')[0].trim();
            if (!cleanCode || !/^\d{10}$/.test(String(accountNumber || ''))) {
                return { success: false, reason: 'rejected', message: 'Enter a valid 10-digit account number.' };
            }

            // Supabase Edge Function 'verify-identity'
            const client = getSupabaseAuthClient();
            if (!client) {
                return { success: false, reason: 'unreachable', message: 'Could not reach the server. Check your connection and try again.' };
            }

            // The function rejects a request with no JWT before it ever looks
            // at the account, so check the session here and say so plainly
            // rather than reporting a misleading "invalid account".
            let token = '';
            try {
                const { data: sessionData } = await client.auth.getSession();
                token = sessionData?.session?.access_token || '';
            } catch (e) { /* fall through to the auth branch below */ }
            if (!token) {
                return { success: false, reason: 'auth', message: 'Your session expired. Please log in again.' };
            }

            try {
                const { data, error } = await client.functions.invoke('verify-identity', {
                    body: { action: 'resolve_account', bankCode: cleanCode, accountNumber }
                });
                const errMsg = String(error?.message || '');
                if (!error && data?.success && data.account_name) {
                    return { success: true, account_name: data.account_name };
                }

                // Read the real HTTP status out of the FunctionsHttpError.
                let status = 0;
                let bodyText = '';
                try {
                    const res = error?.context;
                    if (res && typeof res.status === 'number') {
                        status = res.status;
                        bodyText = await res.clone().text();
                    }
                } catch (e) { /* non-Response context */ }

                if (status === 401 || status === 403) {
                    return { success: false, reason: 'auth', message: 'Your session expired. Please log in again.' };
                }
                // supabase-js reports a function that was never deployed (or
                // was deleted) as a bare 404 with no JSON body.
                if (status === 404) {
                    console.warn('[OddZone] verify-identity edge function is not deployed.');
                    return { success: false, reason: 'not_deployed', message: 'Account verification service is not available yet.' };
                }
                if (/fetch|network|cors|failed to fetch|load failed|timeout/i.test(errMsg) && !status) {
                    console.warn('[OddZone] Could not reach the account verification service:', errMsg);
                    return { success: false, reason: 'unreachable', message: errMsg };
                }

                const message = String(data?.error || bodyText || errMsg || '');
                // Paystack's test keys only allow a handful of live resolves per
                // day, which is a limit on our account, not a fault in the user's
                // account number.
                if (/limit|quota|upgrade to live/i.test(message)) {
                    console.warn('[OddZone] Account resolve quota exhausted:', message);
                    return { success: false, reason: 'quota', message };
                }
                return { success: false, reason: 'rejected', message };
            } catch (e) {
                const message = String(e?.message || e);
                console.warn('[OddZone] Could not reach the account verification service:', message);
                return { success: false, reason: 'unreachable', message };
            }
        }

        let livePaystackBanks = null;
        let bankListLoadPromise = null;
        async function loadPaystackBankOptions(preferredBankCode = '') {
            const selects = [
                document.getElementById('kyc-bank-select'),
                document.getElementById('withdraw-bank')
            ].filter(Boolean);
            if (!selects.length) return;
            if (!livePaystackBanks) {
                if (!bankListLoadPromise) {
                    bankListLoadPromise = (async () => {
                        const client = getSupabaseAuthClient();
                        if (!client) throw new Error('Bank lookup is unavailable. Please check your connection.');
                        const { data: sessionData, error: sessionError } = await client.auth.getSession();
                        if (sessionError || !sessionData?.session) {
                            throw new Error('Please sign in again to load the bank list.');
                        }
                        const { data, error } = await client.functions.invoke('verify-identity', {
                            body: { action: 'list_banks' }
                        });
                        if (error) {
                            let message = error.message || 'Could not load the bank list.';
                            try {
                                const response = error.context;
                                if (response?.clone) {
                                    const body = await response.clone().json();
                                    message = body?.error || message;
                                }
                            } catch (parseError) {
                                console.warn('Could not parse bank-list error response:', parseError);
                            }
                            throw new Error(message);
                        }
                        if (!data?.success || !Array.isArray(data.banks) || !data.banks.length) {
                            throw new Error(data?.error || 'The bank provider returned an empty bank list.');
                        }
                        livePaystackBanks = data.banks
                            .filter(bank => bank && /^\d{2,8}$/.test(String(bank.code)) && String(bank.name || '').trim())
                            .map(bank => ({ code: String(bank.code), name: String(bank.name).trim() }));
                        if (!livePaystackBanks.length) throw new Error('The bank provider returned no usable banks.');
                        return livePaystackBanks;
                    })();
                }
                try {
                    await bankListLoadPromise;
                } catch (error) {
                    bankListLoadPromise = null;
                    throw error;
                } finally {
                    if (livePaystackBanks) bankListLoadPromise = null;
                }
            }

            selects.forEach(select => {
                const previousCode = (select.value || '').split('|')[0];
                const wantedCode = String(preferredBankCode || previousCode || '').trim();
                const fragment = document.createDocumentFragment();
                fragment.appendChild(new Option('Select your bank', ''));
                livePaystackBanks.forEach(bank => {
                    fragment.appendChild(new Option(bank.name, `${bank.code}|${bank.name}`));
                });
                select.replaceChildren(fragment);
                const match = livePaystackBanks.find(bank => bank.code === wantedCode);
                if (match) select.value = `${match.code}|${match.name}`;
            });
        }

        // Turns a failed lookup into one short line for the form, so the player
        // is never left with an empty box wondering whether it worked.
        function accountLookupMessage(result, bankName) {
            switch (result?.reason) {
                case 'quota':
                    return 'The bank name lookup is rate-limited. Please try again later.';
                case 'auth':
                    return 'Please log in again to verify the account name.';
                case 'not_deployed':
                    return 'The bank verification service is not deployed.';
                case 'unreachable':
                    return 'Could not reach the bank lookup service. Check your connection and try again.';
                default: {
                    const detail = String(result?.message || '').replace(/^.*?message["']?\s*:\s*/i, '').slice(0, 90);
                    return detail
                        ? `Could not resolve this ${bankName || 'bank'} account: ${detail}`
                        : `Could not resolve this ${bankName || 'bank'} account number.`;
                }
            }
        }

        function validateBvnOrNin(idNumber, type = 'bvn') {
            const clean = String(idNumber || '').trim();
            if (type !== 'bvn') {
                return { valid: false, error: 'NIN verification is not currently supported. Please use BVN.' };
            }
            if (!/^\d{11}$/.test(clean)) {
                return { valid: false, error: 'BVN must be exactly 11 digits.' };
            }
            return { valid: true };
        }

        function validateLegalName(name) {
            const clean = String(name || '').trim().replace(/\s+/g, ' ');
            if (!clean || clean.length < 5) {
                return { valid: false, error: 'Full legal name must be at least 5 characters long.' };
            }
            const parts = clean.split(' ');
            if (parts.length < 2) {
                return { valid: false, error: 'Please enter both your First Name and Last Name (Surname).' };
            }
            // Reject gibberish / single letters
            for (const part of parts) {
                if (part.length < 2) {
                    return { valid: false, error: 'Each name part must be at least 2 letters long.' };
                }
                if (!/^[A-Za-z'-]+$/.test(part)) {
                    return { valid: false, error: 'Names must only contain letters (no numbers or symbols).' };
                }
            }
            // Block generic test/fake names
            const lower = clean.toLowerCase();
            const fakeNames = ['test user', 'test test', 'john doe', 'jane doe', 'admin user', 'fake name', 'random user', 'demo account', 'player one', 'player two', 'asdf asdf', 'qwerty keyboard', 'sample user'];
            if (fakeNames.includes(lower)) {
                return { valid: false, error: 'Please enter your real legal name as registered on your ID.' };
            }
            return { valid: true, cleanName: clean };
        }

        function validateDateOfBirth(dobString) {
            if (!dobString) {
                return { valid: false, error: 'Please select your Date of Birth.' };
            }
            const dob = new Date(dobString);
            if (isNaN(dob.getTime())) {
                return { valid: false, error: 'Invalid Date of Birth.' };
            }
            const today = new Date();
            let age = today.getFullYear() - dob.getFullYear();
            const monthDiff = today.getMonth() - dob.getMonth();
            if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dob.getDate())) {
                age--;
            }
            if (age < 18) {
                return { valid: false, error: `You must be at least 18 years old to complete verification (Current age: ${age}).` };
            }
            if (age > 105 || dob.getFullYear() < 1920) {
                return { valid: false, error: 'Please provide a realistic Date of Birth.' };
            }
            return { valid: true, age };
        }

        function normalizeBankAccountName(value) {
            return String(value || '').normalize('NFKC').toLocaleLowerCase('en').replace(/\s+/g, ' ').trim();
        }

        let resolveKycDebounce = null;
        async function resolveKycAccountName() {
            clearTimeout(resolveKycDebounce);
            const resolvedEl = document.getElementById('kyc-account-resolved-name');
            const cardEl = document.getElementById('kyc-account-card');
            const cardNameEl = document.getElementById('kyc-card-acc-name');
            const cardBankEl = document.getElementById('kyc-card-acc-bank');
            const accountInput = document.getElementById('kyc-account-input');
            const bankSelect = document.getElementById('kyc-bank-select');
            const accountNumber = (accountInput?.value || '').trim();
            const bankVal = bankSelect?.value || '';
            const [bankCode, bankName] = bankVal.split('|');

            if (!resolvedEl) return;
            if (!/^\d{10}$/.test(accountNumber) || !bankCode) {
                resolvedEl.textContent = '';
                if (cardEl) cardEl.classList.add('hidden');
                const nameInput = document.getElementById('kyc-name-input');
                if (nameInput) nameInput.value = '';
                return;
            }

            resolvedEl.textContent = `Verifying ${bankName} account…`;
            resolvedEl.className = 'mt-1 text-[11px] font-semibold text-cyan-300 min-h-4';
            if (cardEl) cardEl.classList.add('hidden');
            const nameInput = document.getElementById('kyc-name-input');
            if (nameInput) nameInput.value = '';

            resolveKycDebounce = setTimeout(async () => {
                const liveResult = await fetchLivePaystackAccountName(bankCode, accountNumber);
                if (accountInput.value.trim() !== accountNumber || bankSelect.value !== bankVal) return;
                if (liveResult && liveResult.success && liveResult.account_name) {
                    if (activeUser.isVerified && activeUser.kyc?.legalName
                        && normalizeBankAccountName(liveResult.account_name)
                            !== normalizeBankAccountName(activeUser.kyc.legalName)) {
                        if (cardEl) cardEl.classList.add('hidden');
                        resolvedEl.textContent = 'Withdrawal failed: The bank account name must match your verified account name.';
                        resolvedEl.className = 'mt-1 text-[11px] font-semibold text-rose-300 min-h-4';
                        return;
                    }
                    resolvedEl.textContent = '';
                    if (cardEl && cardNameEl && cardBankEl) {
                        cardNameEl.textContent = liveResult.account_name;
                        cardBankEl.textContent = `${bankName} · ${accountNumber}`;
                        cardEl.classList.remove('hidden');
                    }
                    if (nameInput) nameInput.value = liveResult.account_name;
                    return;
                }
                // The lookup did not return a name. Showing the number back with
                // the account holder's own name stamped on it looks like a
                // verified match while proving nothing, so the card stays hidden
                // and the reason is spelled out instead.
                if (cardEl) cardEl.classList.add('hidden');
                if (nameInput) nameInput.value = '';
                resolvedEl.textContent = `⚠️ ${accountLookupMessage(liveResult, bankName)}`;
                resolvedEl.className = 'mt-1 text-[11px] font-semibold text-amber-300 min-h-4';
            }, 300);
        }

        let pendingSmileSessionId = null;

        function setKycStatus(message, isError = false) {
            const status = document.getElementById('kyc-status-msg');
            if (!status) return;
            status.textContent = message;
            status.className = `min-h-4 text-center text-xs ${isError ? 'text-rose-300' : 'text-emerald-300'}`;
        }

        function setKycVerificationLoading(isLoading, detail = 'Checking your bank account name.') {
            const overlay = document.getElementById('kyc-verification-loading');
            const detailEl = document.getElementById('kyc-loader-detail');
            if (!overlay) return;
            overlay.classList.toggle('hidden', !isLoading);
            overlay.setAttribute('aria-hidden', String(!isLoading));
            if (detailEl) detailEl.textContent = detail;
        }

        function updateKycIdNumberPrompt() {
            const idType = document.getElementById('kyc-id-type')?.value === 'NIN' ? 'NIN' : 'BVN';
            const label = document.getElementById('kyc-id-number-label');
            const input = document.getElementById('kyc-id-number');
            if (label) label.textContent = `11-digit ${idType}`;
            if (input) input.placeholder = `11-digit ${idType}`;
        }

        async function getKycFunctionErrorMessage(error, data, fallback) {
            if (typeof data?.error === 'string' && data.error.trim()) return data.error.trim();

            const response = error?.context;
            if (response?.clone) {
                try {
                    const payload = await response.clone().json();
                    if (typeof payload?.error === 'string' && payload.error.trim()) return payload.error.trim();
                    if (typeof payload?.message === 'string' && payload.message.trim()) return payload.message.trim();
                } catch (parseError) {
                    console.warn('Could not parse identity verification error response:', parseError);
                }
            }

            const message = typeof error?.message === 'string' ? error.message.trim() : '';
            if (message && !/returned a non-2xx status code/i.test(message)) return message;
            if (response?.status) return `${fallback} (HTTP ${response.status}).`;
            return fallback;
        }

        function setKycButtonBusy(isBusy, label = 'VERIFY IDENTITY AND FACE') {
            const button = document.getElementById('btn-submit-kyc');
            if (!button) return;
            button.disabled = isBusy;
            button.innerHTML = isBusy
                ? '<i class="fa-solid fa-spinner fa-spin text-xs"></i><span>CONNECTING SECURELY…</span>'
                : `<i class="fa-solid fa-shield-halved text-xs"></i><span>${label}</span>`;
        }

        async function ensureSmileIdentitySdk() {
            if (typeof window.SmileIdentity === 'function') return;
            await new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.src = 'https://cdn.usesmileid.com/inline/v12/js/script.min.js';
                script.async = true;
                script.onload = resolve;
                script.onerror = () => reject(new Error('Could not load the Smile ID verification flow.'));
                document.head.appendChild(script);
            });
            if (typeof window.SmileIdentity !== 'function') {
                throw new Error('Smile ID verification is unavailable. Refresh the page and try again.');
            }
        }

        async function startBiometricKyc() {
            if (pendingSmileSessionId) {
                await checkBiometricKycStatus(pendingSmileSessionId);
                return;
            }
            if (activeUser.isGuest || !activeUser.id) {
                setKycStatus('Please sign in to a registered account before verifying.', true);
                return;
            }

            const client = getSupabaseAuthClient();
            if (!client) {
                setKycStatus('Identity verification service is unavailable. Check your connection.', true);
                return;
            }
            const idType = document.getElementById('kyc-id-type')?.value || '';
            const idNumber = document.getElementById('kyc-id-number')?.value.trim() || '';
            const firstName = document.getElementById('kyc-first-name')?.value.trim().replace(/\s+/g, ' ') || '';
            const lastName = document.getElementById('kyc-last-name')?.value.trim().replace(/\s+/g, ' ') || '';
            const consentGranted = document.getElementById('kyc-data-consent')?.checked === true;
            if (!payoutEditOnly) {
                if (!['BVN', 'NIN'].includes(idType) || !/^\d{11}$/.test(idNumber)) {
                    setKycStatus(`Enter your valid 11-digit ${idType || 'BVN/NIN'}.`, true);
                    return;
                }
                const namePattern = /^[\p{L}\p{M}][\p{L}\p{M} .'-]{1,99}$/u;
                if (!namePattern.test(firstName) || !namePattern.test(lastName)) {
                    setKycStatus('Enter your first and last name as shown on your ID.', true);
                    return;
                }
                if (!activeUser.email || !consentGranted) {
                    setKycStatus('Confirm the identity-data consent before continuing.', true);
                    return;
                }
            }
            const bankSelect = document.getElementById('kyc-bank-select');
            const accountInput = document.getElementById('kyc-account-input');
            const bankValue = bankSelect?.value || '';
            const [bankCode, bankName] = bankValue.split('|');
            const accountNumber = accountInput?.value.trim() || '';
            if (!bankCode || !bankName || !/^\d{10}$/.test(accountNumber)) {
                setKycStatus('Select your payout bank and enter its 10-digit account number.', true);
                return;
            }

            setKycButtonBusy(true);
            setKycStatus('Checking and saving your payout bank account…');
            setKycVerificationLoading(true, 'Verifying your bank account and account-holder name.');
            try {
                const { data: sessionData, error: sessionError } = await client.auth.getSession();
                if (sessionError || !sessionData?.session) {
                    throw new Error('Your login session expired. Sign in again and retry.');
                }

                const { data: payoutData, error: payoutError } = await client.functions.invoke('verify-identity', {
                    body: { action: 'save_payout_account', bankCode, bankName, accountNumber }
                });
                if (payoutError || !payoutData?.success) {
                    throw new Error(await getKycFunctionErrorMessage(payoutError, payoutData, 'Could not verify your payout account.'));
                }

                if (payoutEditOnly) {
                    payoutEditOnly = false;
                    activeUser.kyc = {
                        ...(activeUser.kyc || {}),
                        bankCode,
                        bankName,
                        accountNumber,
                        accountName: payoutData.account_name || ''
                    };
                    saveCurrentUserSession(activeUser);
                    const users = readUsers();
                    const userIndex = users.findIndex(user => user.email.toLowerCase() === activeUser.email.toLowerCase());
                    if (userIndex >= 0) {
                        users[userIndex].kyc = activeUser.kyc;
                        writeUsers(users);
                    }
                    document.getElementById('kyc-form')?.classList.add('hidden');
                    document.getElementById('kyc-verified-view')?.classList.remove('hidden');
                    setKycButtonBusy(false, 'IDENTITY VERIFIED');
                    setKycStatus('Bank account verified. Its holder name matches your verified identity.');
                    return;
                }

                await ensureSmileIdentitySdk();
                setKycStatus('Preparing your secure biometric verification…');
                const { data, error } = await client.functions.invoke('verify-identity', {
                    body: { action: 'start_biometric' }
                });
                if (error || !data?.success || !data.token || !data.session_id) {
                    throw new Error(await getKycFunctionErrorMessage(error, data, 'Could not start biometric verification.'));
                }

                pendingSmileSessionId = data.session_id;
                setKycVerificationLoading(false);
                window.SmileIdentity({
                    token: data.token,
                    product: 'biometric_kyc',
                    callback_url: data.callback_url,
                    environment: data.environment,
                    partner_details: data.partner_details,
                    id_selection: { NG: [idType] },
                    id_info: {
                        NG: { [idType]: { id_number: idNumber } }
                    },
                    user_details: {
                        given_names: firstName,
                        last_name: lastName,
                        email: activeUser.email
                    },
                    partner_params: { oddzone_session_id: data.session_id },
                    onResult: (result) => {
                        ['kyc-id-number', 'kyc-first-name', 'kyc-last-name'].forEach(id => {
                            const input = document.getElementById(id);
                            if (input) input.value = '';
                        });
                        const consent = document.getElementById('kyc-data-consent');
                        if (consent) consent.checked = false;
                        if (result.status === 'success') {
                            setKycButtonBusy(false, 'CHECK VERIFICATION STATUS');
                            setKycStatus('Submitted securely. Waiting for Smile ID to finish the ID, selfie, and liveness checks…');
                            void pollBiometricKycResult(data.session_id);
                        } else if (result.status === 'failure') {
                            pendingSmileSessionId = null;
                            setKycButtonBusy(false);
                            setKycStatus(result.error?.message || 'Smile ID could not submit the verification. Please retry.', true);
                        } else {
                            setKycButtonBusy(false, 'VERIFY IDENTITY AND FACE');
                            setKycStatus('Verification was closed before it was submitted.', true);
                        }
                    }
                });
                setKycButtonBusy(false, 'CHECK VERIFICATION STATUS');
                setKycStatus('Complete the consent, ID, and live selfie steps in the Smile ID window.');
            } catch (error) {
                console.error('Could not start Smile ID verification:', error);
                setKycButtonBusy(false);
                setKycStatus(error?.message || 'Could not start biometric verification. Please retry.', true);
            } finally {
                setKycVerificationLoading(false);
            }
        }

        async function checkBiometricKycStatus(sessionId) {
            if (!sessionId) {
                setKycStatus('No submitted verification is waiting for a result.', true);
                return 'error';
            }
            const client = getSupabaseAuthClient();
            if (!client) {
                setKycStatus('Could not reach the verification service. Check your connection.', true);
                return 'error';
            }
            setKycVerificationLoading(true, 'Checking the Smile ID result and matching your bank-account name.');
            try {
                const { data, error } = await client.functions.invoke('verify-identity', {
                    body: { action: 'biometric_status', session_id: sessionId }
                });
                if (error || !data?.success) {
                    throw new Error(await getKycFunctionErrorMessage(error, data, 'Could not check the verification status.'));
                }
                if (data.status === 'clear') {
                    pendingSmileSessionId = null;
                    const hasTrustedName = Boolean(
                        data.profile?.verified_legal_name && data.profile?.legal_name_verified_at
                    );
                    activeUser.isVerified = true;
                    activeUser.kyc = {
                        ...(activeUser.kyc || {}),
                        type: 'biometric',
                        idMasked: data.profile?.kyc_id_masked || '***',
                        name: data.profile?.verified_legal_name || activeUser.name,
                        legalName: data.profile?.verified_legal_name || '',
                        legalNameVerifiedAt: data.profile?.legal_name_verified_at || '',
                        bankCode: data.profile?.bank_code || '',
                        bankName: data.profile?.bank_name || '',
                        accountNumber: data.profile?.account_number || '',
                        verifiedAt: data.completed_at
                    };
                    saveCurrentUserSession(activeUser);
                    const users = readUsers();
                    const userIndex = users.findIndex(user => user.email.toLowerCase() === activeUser.email.toLowerCase());
                    if (userIndex >= 0) {
                        users[userIndex].isVerified = true;
                        users[userIndex].kyc = activeUser.kyc;
                        writeUsers(users);
                    }
                    updateKycUI();
                    setKycButtonBusy(false, 'IDENTITY VERIFIED');
                    if (!hasTrustedName) {
                        setKycStatus('Smile ID verified your identity, but did not return the legal name needed to match your bank. Retry verification or contact support.', true);
                    } else if (data.bank_name_matches === true) {
                        setKycStatus('Smile ID verified your BVN/NIN and live face. The linked bank account name also matches.');
                    } else if (data.bank_name_matches === false) {
                        setKycStatus('Your identity is verified, but the bank account holder name does not match. Update your payout bank account before withdrawing.', true);
                    } else {
                        setKycStatus(data.bank_match_error || 'Your identity is verified, but the linked bank account name could not be confirmed. Retry or update your payout bank account.', true);
                    }
                    const details = document.getElementById('kyc-verified-details');
                    if (details && hasTrustedName) {
                        details.textContent = data.bank_name_matches === true
                            ? `Biometric identity and bank name confirmed · ${activeUser.kyc.idMasked}`
                            : `Biometric identity confirmed; bank-name match required · ${activeUser.kyc.idMasked}`;
                    }
                    document.getElementById('kyc-verified-view')?.classList.toggle('hidden', !hasTrustedName);
                    document.getElementById('kyc-form')?.classList.toggle('hidden', hasTrustedName);
                    if (hasTrustedName && data.bank_name_matches === true && kycTriggerOrigin === 'withdrawal') {
                        setTimeout(() => {
                            closeKycModal();
                            openWithdrawModal();
                        }, 1200);
                    }
                    return 'clear';
                }
                if (['attention', 'block', 'error'].includes(data.status)) {
                    pendingSmileSessionId = null;
                    setKycButtonBusy(false);
                    const message = data.status === 'attention'
                        ? 'Smile ID needs a manual review. Please contact support before retrying.'
                        : data.status === 'block'
                            ? 'Smile ID could not verify the identity or liveness. Check your details and retry, or contact support.'
                            : 'Smile ID could not complete the check. Please retry later.';
                    setKycStatus(message, true);
                    return data.status;
                }
                setKycStatus('Smile ID is still processing your verification. You can check again shortly.');
                return 'pending';
            } catch (error) {
                console.error('Could not check Smile ID status:', error);
                setKycStatus(error?.message || 'Could not check verification status.', true);
                return 'error';
            } finally {
                setKycVerificationLoading(false);
            }
        }

        async function pollBiometricKycResult(sessionId) {
            for (let attempt = 0; attempt < 36; attempt++) {
                await new Promise(resolve => setTimeout(resolve, 5000));
                const status = await checkBiometricKycStatus(sessionId);
                if (status !== 'pending') return;
            }
            setKycStatus('The verification is still processing. Use “Check Verification Status” to check again.');
        }

        async function handleKycSubmit(event) {
            event.preventDefault();
            const statusEl = document.getElementById('kyc-status-msg');
            function setKycMsg(text, isErr) {
                if (statusEl) {
                    statusEl.textContent = text;
                    statusEl.style.color = isErr ? '#f87171' : '#86efac';
                }
            }
            if (activeUser.isGuest) {
                setKycMsg('Please log in with a registered account to complete KYC verification.', true);
                return;
            }

            const numInput = document.getElementById('kyc-number-input');
            const bankSelect = document.getElementById('kyc-bank-select');
            const accountInput = document.getElementById('kyc-account-input');
            const nameInput = document.getElementById('kyc-name-input');
            const dobInput = document.getElementById('kyc-dob-input');
            const submitBtn = document.getElementById('btn-submit-kyc');

            const idNumber = (numInput?.value || '').trim();
            const bankVal = bankSelect?.value || '';
            const [bankCode, bankName] = bankVal.split('|');
            const accountNumber = (accountInput?.value || '').trim();
            const rawLegalName = (nameInput?.value || '').trim();
            const dob = dobInput?.value;

            // Check BVN format; only the provider can confirm the identity.
            const idCheck = validateBvnOrNin(idNumber, currentKycType);
            if (!idCheck.valid) {
                setKycMsg(`❌ ${idCheck.error}`, true);
                return;
            }

            // 2. Bank Selection check
            if (!bankCode || !bankName) {
                setKycMsg('❌ Please select your Nigerian payout bank.', true);
                return;
            }

            // 3. Central Bank of Nigeria NUBAN check digit algorithm
            if (!/^\d{10}$/.test(accountNumber)) {
                setKycMsg('❌ Please enter a valid 10-digit Nigerian NUBAN account number.', true);
                return;
            }

            // 4. Full Legal Name validation
            const nameCheck = validateLegalName(rawLegalName);
            if (!nameCheck.valid) {
                setKycMsg(`❌ ${nameCheck.error}`, true);
                return;
            }
            const legalName = nameCheck.cleanName;

            // 5. Date of Birth & 18+ Age check
            const dobCheck = validateDateOfBirth(dob);
            if (!dobCheck.valid) {
                setKycMsg(`❌ ${dobCheck.error}`, true);
                return;
            }

            // Disable submit button during verification check
            if (submitBtn) {
                submitBtn.disabled = true;
                submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin text-xs"></i><span>VERIFYING BVN WITH BANK…</span>';
            }
            setKycMsg('🔍 Verifying details against Nigerian banking records (₦0.00 zero cost)…', false);

            if (currentKycType !== 'bvn') {
                if (submitBtn) submitBtn.disabled = false;
                setKycMsg('NIN verification is not available. Choose BVN or contact support.', true);
                return;
            }
            if (!activeUser.id) {
                if (submitBtn) submitBtn.disabled = false;
                setKycMsg('A server-backed account is required for identity verification. Please sign in again.', true);
                return;
            }

            let verifiedAccountName = '';
            try {
                const client = getSupabaseAuthClient();
                if (!client) throw new Error('Identity verification service is unavailable.');
                const { data: sessionData, error: sessionError } = await client.auth.getSession();
                if (sessionError || !sessionData?.session) {
                    throw new Error('Your login session expired. Please sign in again.');
                }
                const { data, error } = await client.functions.invoke('verify-identity', {
                    body: {
                        action: 'match_bvn',
                        bvn: idNumber,
                        bankCode,
                        bankName,
                        accountNumber,
                        legalName,
                        dateOfBirth: dob
                    }
                });
                if (error) {
                    let message = error.message || 'Identity verification failed.';
                    try {
                        const response = error.context;
                        if (response?.clone) {
                            const body = await response.clone().json();
                            message = body?.error || message;
                        }
                    } catch (parseError) {
                        console.warn('Could not parse identity verification error:', parseError);
                    }
                    throw new Error(message);
                }
                if (!data?.success || !data.account_name || !data.masked_bvn) {
                    throw new Error(data?.error || 'Your identity could not be verified by the provider.');
                }

                verifiedAccountName = data.account_name;
                activeUser.isVerified = true;
                activeUser.kyc = {
                    type: 'bvn',
                    idMasked: data.masked_bvn,
                    name: verifiedAccountName,
                    bankCode,
                    bankName,
                    accountNumber,
                    accountName: data.account_name,
                    verifiedAt: new Date().toISOString()
                };
                saveCurrentUserSession(activeUser);
                const users = readUsers();
                const userIndex = users.findIndex(user => user.email.toLowerCase() === activeUser.email.toLowerCase());
                if (userIndex >= 0) {
                    users[userIndex].isVerified = true;
                    users[userIndex].kyc = activeUser.kyc;
                    writeUsers(users);
                }
            } catch (error) {
                console.error('Identity verification failed:', error);
                setKycMsg(error?.message || 'Identity verification failed. Please try again.', true);
                return;
            } finally {
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.innerHTML = '<i class="fa-solid fa-shield-halved text-xs"></i><span>VERIFY REAL IDENTITY</span>';
                }
            }

            updateKycUI();
            setKycMsg(`✅ Verification successful! Your BVN is matched to ${verifiedAccountName} and the bank account is linked.`, false);

            if (submitBtn) submitBtn.innerHTML = '<i class="fa-solid fa-circle-check text-xs"></i><span>IDENTITY VERIFIED</span>';

            setTimeout(() => {
                closeKycModal();
                if (kycTriggerOrigin === 'withdrawal') {
                    openWithdrawModal();
                }
            }, 1400);
        }

        let resolveAccountDebounce = null;
        async function resolveWithdrawAccountName() {
            clearTimeout(resolveAccountDebounce);
            const resolvedEl = document.getElementById('withdraw-resolved-name');
            const cardEl = document.getElementById('withdraw-account-card');
            const cardNameEl = document.getElementById('withdraw-card-acc-name');
            const cardBankEl = document.getElementById('withdraw-card-acc-bank');
            const accountInput = document.getElementById('withdraw-account');
            const bankSelect = document.getElementById('withdraw-bank');
            const accountNumber = (accountInput?.value || '').trim();
            const bankVal = bankSelect?.value || '';
            const [bankCode, bankName] = bankVal.split('|');

            if (!resolvedEl) return;
            if (!/^\d{10}$/.test(accountNumber) || !bankCode) {
                resolvedEl.textContent = '';
                if (cardEl) cardEl.classList.add('hidden');
                return;
            }

            resolvedEl.textContent = 'Verifying bank account with Paystack…';
            resolvedEl.className = 'mt-1 text-[11px] font-semibold text-slate-400 min-h-4';

            resolveAccountDebounce = setTimeout(async () => {
                const liveResult = await fetchLivePaystackAccountName(bankCode, accountNumber);
                if (accountInput.value.trim() !== accountNumber || bankSelect.value !== bankVal) return;
                if (liveResult && liveResult.success && liveResult.account_name) {
                    const legalName = activeUser.kyc?.legalName;
                    if (!legalName || normalizeBankAccountName(liveResult.account_name)
                        !== normalizeBankAccountName(legalName)) {
                        if (cardEl) cardEl.classList.add('hidden');
                        resolvedEl.textContent = 'Withdrawal failed: The bank account name must match your verified account name.';
                        resolvedEl.className = 'mt-1 text-[11px] font-semibold text-rose-300 min-h-4';
                        return;
                    }
                    resolvedEl.textContent = '';
                    if (cardEl && cardNameEl && cardBankEl) {
                        cardNameEl.textContent = liveResult.account_name;
                        cardBankEl.textContent = `${bankName} · ${accountNumber}`;
                        cardEl.classList.remove('hidden');
                    }
                    return;
                }
                if (cardEl) cardEl.classList.add('hidden');
                resolvedEl.textContent = `⚠️ ${accountLookupMessage(liveResult, bankName)}`;
                resolvedEl.className = 'mt-1 text-[11px] font-semibold text-amber-300 min-h-4';
            }, 300);
        }

        function openWithdrawModal() {
            if (activeUser.isGuest) {
                alert('Please log in to your account to withdraw funds.');
                return;
            }
            if (!activeUser.isVerified
                || !activeUser.kyc?.legalName
                || !activeUser.kyc?.legalNameVerifiedAt) {
                openKycModal('withdrawal');
                return;
            }
            loadPaystackBankOptions(activeUser.kyc?.bankCode || '').catch(error => {
                console.error('Could not load Nigerian bank list:', error);
                const status = document.getElementById('withdraw-resolved-name');
                if (status) status.textContent = error?.message || 'Could not load the bank list.';
            });
            const maxEl = document.getElementById('withdraw-max-balance');
            if (maxEl) maxEl.textContent = `₦${userWalletBalance.toLocaleString()}`;
            const amountInput = document.getElementById('withdraw-amount');
            if (amountInput) amountInput.value = Math.min(userWalletBalance, 5000);

            // Prefill with verified KYC bank details
            const bankSelect = document.getElementById('withdraw-bank');
            const accountInput = document.getElementById('withdraw-account');
            const cardEl = document.getElementById('withdraw-account-card');
            const cardNameEl = document.getElementById('withdraw-card-acc-name');
            const cardBankEl = document.getElementById('withdraw-card-acc-bank');
            const resolvedEl = document.getElementById('withdraw-resolved-name');

            if (activeUser.kyc?.bankCode && activeUser.kyc?.accountNumber) {
                if (bankSelect && activeUser.kyc.bankCode) {
                    const matchOpt = Array.from(bankSelect.options).find(o => o.value.startsWith(activeUser.kyc.bankCode));
                    if (matchOpt) bankSelect.value = matchOpt.value;
                }
                if (accountInput) {
                    accountInput.value = activeUser.kyc.accountNumber;
                }
                if (cardEl && cardNameEl && cardBankEl) {
                    cardNameEl.textContent = activeUser.kyc.accountName || activeUser.kyc.name || 'Verified Recipient';
                    cardBankEl.textContent = `${activeUser.kyc.bankName || 'Nigerian Bank'} · ${activeUser.kyc.accountNumber}`;
                    cardEl.classList.remove('hidden');
                }
                if (resolvedEl) resolvedEl.textContent = '';
            } else {
                if (cardEl) cardEl.classList.add('hidden');
                if (resolvedEl) resolvedEl.textContent = '';
            }

            const msgEl = document.getElementById('withdraw-status-msg');
            if (msgEl) msgEl.textContent = '';
            document.getElementById('withdraw-modal').classList.remove('hidden');
        }

        function closeWithdrawModal() {
            document.getElementById('withdraw-modal').classList.add('hidden');
        }

        async function submitWithdrawal() {
            const msgEl = document.getElementById('withdraw-status-msg');
            const submitBtn = document.getElementById('btn-submit-withdrawal');
            function setWdMsg(text, isErr) {
                if (msgEl) { msgEl.textContent = text; msgEl.style.color = isErr ? '#f87171' : '#86efac'; }
            }
            if (activeUser.isGuest) { setWdMsg('Log in to withdraw funds.', true); return; }
            if (!activeUser.isVerified
                || !activeUser.kyc?.legalName
                || !activeUser.kyc?.legalNameVerifiedAt) {
                setWdMsg('Complete identity verification and confirm your provider-verified legal name before withdrawing.', true);
                openKycModal('withdrawal');
                return;
            }
            const bankSelect = document.getElementById('withdraw-bank');
            const accountInput = document.getElementById('withdraw-account');
            const amountInput = document.getElementById('withdraw-amount');
            const bankVal = bankSelect?.value || '';
            const accountNumber = (accountInput?.value || '').trim();
            const amount = Number(amountInput?.value || 0);
            const [bankCode, bankName] = bankVal.split('|');
            if (!bankCode || !bankName) { setWdMsg('Select your bank.', true); return; }
            if (!/^\d{10}$/.test(accountNumber)) { setWdMsg('Enter a valid 10-digit account number.', true); return; }
            if (String(activeUser.kyc?.bankCode || '') !== bankCode
                || activeUser.kyc?.accountNumber !== accountNumber) {
                setWdMsg('Withdrawals can only be sent to the bank account linked to your verified profile.', true);
                return;
            }
            if (!Number.isSafeInteger(amount) || amount < 1000) {
                setWdMsg('Minimum withdrawal is ₦1,000. Enter a whole-naira amount.', true);
                return;
            }
            if (amount > userWalletBalance) { setWdMsg('Amount exceeds your available balance.', true); return; }

            const client = getSupabaseAuthClient();
            if (!client || !activeUser.id) {
                setWdMsg('Sign in again before submitting a withdrawal.', true);
                return;
            }
            if (submitBtn) {
                submitBtn.disabled = true;
                submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin text-xs"></i><span>VERIFYING AND SUBMITTING…</span>';
            }
            setWdMsg('Verifying your account status and bank account name…', false);

            const requestKey = `oddzone-withdrawal-request:${activeUser.id}`;
            let pendingRequest;
            try {
                pendingRequest = JSON.parse(localStorage.getItem(requestKey) || 'null');
            } catch (error) {
                console.error('Could not read the pending withdrawal reference:', error);
                setWdMsg('A previous withdrawal needs support review before a new request can be submitted.', true);
                if (submitBtn) submitBtn.disabled = false;
                return;
            }
            if (pendingRequest && Number(pendingRequest.amount) !== amount) {
                setWdMsg('Retry the pending withdrawal with the same amount before starting another request.', true);
                if (submitBtn) submitBtn.disabled = false;
                return;
            }
            let requestId;
            try {
                requestId = typeof pendingRequest?.requestId === 'string'
                    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(pendingRequest.requestId)
                    ? pendingRequest.requestId
                    : createStakeRequestId();
                if (!pendingRequest || pendingRequest.requestId !== requestId) {
                    pendingRequest = { requestId, amount };
                    localStorage.setItem(requestKey, JSON.stringify(pendingRequest));
                }
            } catch (error) {
                console.error('Could not prepare an idempotent withdrawal request:', error);
                setWdMsg(error?.message || 'Could not safely prepare the withdrawal. Please retry.', true);
                if (submitBtn) submitBtn.disabled = false;
                return;
            }

            try {
                const { data, error } = await client.functions.invoke('verify-identity', {
                    body: { action: 'request_withdrawal', amount, request_id: requestId }
                });
                if (error || !data?.success || !data.withdrawal?.id) {
                    let message = data?.error || error?.message || 'The server did not confirm the withdrawal request.';
                    try {
                        const response = error?.context;
                        if (response?.clone) {
                            const payload = await response.clone().json();
                            message = payload?.error || message;
                        }
                    } catch (parseError) {
                        console.warn('Could not read withdrawal submission error:', parseError);
                    }
                    throw new Error(message);
                }

                localStorage.removeItem(requestKey);
                const record = {
                    bankName,
                    bankCode,
                    accountNumber,
                    accountName: activeUser.kyc.legalName,
                    amount,
                    status: data.withdrawal.status || 'Pending',
                    reference: data.withdrawal.reference || requestId,
                    time: new Date().toISOString()
                };
                const withdrawals = JSON.parse(localStorage.getItem(STORAGE_KEYS.withdrawals) || '[]');
                withdrawals.unshift(record);
                localStorage.setItem(STORAGE_KEYS.withdrawals, JSON.stringify(withdrawals.slice(0, 50)));
                const transactions = JSON.parse(localStorage.getItem(STORAGE_KEYS.transactions) || '[]');
                transactions.unshift({
                    title: `Withdrawal — ${bankName}`,
                    type: 'withdrawal',
                    amount,
                    detail: new Date().toLocaleString(),
                    reference: record.reference
                });
                localStorage.setItem(STORAGE_KEYS.transactions, JSON.stringify(transactions.slice(0, 100)));
                await refreshWalletFromServer();
                renderWalletTransactions();
                setWdMsg(`₦${amount.toLocaleString()} withdrawal request submitted for review. Reference: ${record.reference}`);
                setTimeout(() => closeWithdrawModal(), 3000);
            } catch (error) {
                console.error('Withdrawal request failed:', error);
                setWdMsg(error?.message || 'Could not submit the withdrawal. Please retry.', true);
            } finally {
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.innerHTML = '<i class="fa-solid fa-arrow-up-from-bracket text-xs"></i><span>REQUEST WITHDRAWAL</span>';
                }
            }
        }

        renderWalletTransactions();

        // ── GAME LAUNCH FUNCTIONS ─────────────────────────────────────────────

        function playPracticeMatch() {
            closeGameOptions();
            launchGameModule('practice');
        }

        function selectStakeAmount(amount) {
            selectedStakeAmount = Number(amount);
            const payout = Math.floor(selectedStakeAmount * 2 * (1 - RAKE_PERCENT / 100));
            // Update preset buttons
            document.querySelectorAll('.stake-btn').forEach(btn => {
                const isActive = Number(btn.dataset.stake) === selectedStakeAmount;
                btn.classList.toggle('active', isActive);
                btn.classList.toggle('border-amber-400', isActive);
                btn.classList.toggle('bg-amber-400/20', isActive);
                btn.classList.toggle('text-amber-200', isActive);
                btn.classList.toggle('border-white/10', !isActive);
                btn.classList.toggle('bg-darkBg', !isActive);
            });
            // Update display
            const dispAmt = document.getElementById('stake-display-amount');
            const dispPayout = document.getElementById('stake-payout-amount');
            const dispBtn = document.getElementById('stake-btn-amount');
            if (dispAmt) dispAmt.textContent = `₦${selectedStakeAmount.toLocaleString()}`;
            if (dispPayout) dispPayout.textContent = `₦${payout.toLocaleString()}`;
            if (dispBtn) dispBtn.textContent = selectedStakeAmount.toLocaleString();
        }

        // Keep preset shortcuts while allowing custom whole-naira stakes.
        const STAKE_PRESETS = [100, 500, 1000, 2000, 5000];
        const MIN_STAKE = 100;
        const MAX_STAKE = 10000000;

        function isValidStakeAmount(amount) {
            return Number.isSafeInteger(Number(amount))
                && Number(amount) >= MIN_STAKE
                && Number(amount) <= MAX_STAKE;
        }

        // Shared by stake validation and startStakeChallenge().
        function setStakeErr(msg) {
            const el = document.getElementById('stake-error-status');
            if (el) el.textContent = msg;
        }

        function createStakeRequestId() {
            if (!window.crypto?.getRandomValues) {
                throw new Error('Secure request IDs are unavailable in this browser.');
            }
            const bytes = new Uint8Array(16);
            window.crypto.getRandomValues(bytes);
            bytes[6] = (bytes[6] & 0x0f) | 0x40;
            bytes[8] = (bytes[8] & 0x3f) | 0x80;
            const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
            return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
        }

        function getOrCreateStakeRequestId(storageKey) {
            let requestId = localStorage.getItem(storageKey);
            if (!requestId) {
                requestId = createStakeRequestId();
                localStorage.setItem(storageKey, requestId);
            }
            return requestId;
        }

        function readStakeOpenRequest(storageKey) {
            const saved = localStorage.getItem(storageKey);
            if (!saved) return null;
            try {
                const request = JSON.parse(saved);
                if (request?.requestId && request.gameId && Number.isSafeInteger(request.stake)) return request;
            } catch (error) {
                throw new Error('A previous stake request needs recovery. Clear browser storage only after confirming its server status.');
            }
            throw new Error('A previous stake request is incomplete and cannot be safely replaced.');
        }

        function getOrCreateStakeOpenRequest(storageKey, gameId, stake) {
            const existing = readStakeOpenRequest(storageKey);
            if (existing) return existing;
            const request = { requestId: createStakeRequestId(), gameId, stake };
            localStorage.setItem(storageKey, JSON.stringify(request));
            return request;
        }

        async function startStakeChallenge() {
            setStakeErr('');

            if (stakeOpenInProgress) return;
            if (activeUser.isGuest || !activeUser.id) {
                setStakeErr('You must be logged in to stake real money.');
                return;
            }
            const storageKey = `oddzone-pending-stake-open:${activeUser.id}`;
            let pendingRequest;
            try {
                pendingRequest = readStakeOpenRequest(storageKey);
            } catch (error) {
                setStakeErr(error?.message || 'Could not safely prepare the stake request.');
                return;
            }
            const requestGameId = pendingRequest?.gameId || selectedGameId;
            const requestStake = pendingRequest?.stake ?? selectedStakeAmount;
            const selectedGame = GAME_CATALOG.find(game => game.id === requestGameId);
            if (selectedGame?.supportsStake === false) {
                setStakeErr('Stake challenges are not available for this game yet.');
                return;
            }
            if (!isValidStakeAmount(requestStake)) {
                setStakeErr(`Enter a whole-naira stake from ₦${MIN_STAKE.toLocaleString()} to ₦${MAX_STAKE.toLocaleString()}.`);
                return;
            }

            const client = getSupabaseAuthClient();

            // The stake is debited server-side by open_duel(). Doing it in the
            // browser meant anyone could edit wallet_balance in DevTools and
            // stake money they did not have, so the client never writes the
            // balance itself any more.
            if (!client || !activeUser.id) {
                setStakeErr('Could not reach the server. Check your connection and try again.');
                return;
            }

            const button = document.getElementById('start-stake-challenge-btn');
            stakeOpenInProgress = true;
            if (button) button.disabled = true;
            try {
                const request = getOrCreateStakeOpenRequest(storageKey, requestGameId, requestStake);
                const { data, error } = await runWithFreshSupabaseSession(client, () => client.rpc('open_duel_once', {
                    p_game_id: requestGameId,
                    p_stake: requestStake,
                    p_request_id: request.requestId
                }));
                if (error) throw error;
                const balance = Number(data?.balance);
                const serverPayout = Number(data?.payout);
                if (!data?.challenge_id || !Number.isFinite(balance) || !Number.isFinite(serverPayout)) {
                    throw new Error('The server did not return a complete stake confirmation.');
                }

                localStorage.removeItem(storageKey);
                userWalletBalance = balance;
                updateWalletDisplay();

                selectedGameId = requestGameId;
                selectedGameTitle = selectedGame?.title || requestGameId;
                selectStakeAmount(requestStake);
                activeStakeChallenge = {
                    id: data.challenge_id,
                    gameId: requestGameId,
                    gameTitle: selectedGameTitle,
                    stake: requestStake,
                    payout: serverPayout,
                    status: data.status || 'playing',
                    opponentId: data.opponent_id || null,
                    // Whoever opened the duel is the host and breaks. Recorded
                    // so the seat decision never depends on opponent_id, which
                    // is "the other player" from BOTH sides.
                    creatorId: activeUser.id
                };

                closeGameOptions();
                beginDuelSearch(activeStakeChallenge);
            } catch (e) {
                console.warn('open_duel_once failed:', e);
                const raw = e?.message || '';
                if (/could not find the function|schema cache|does not exist|42P01|42883/i.test(raw)) {
                    setStakeErr('Betting is not available yet — apply the latest Supabase migrations before retrying.');
                } else {
                    setStakeErr(raw || 'Could not start the duel. Retry to safely check whether the stake was opened.');
                }
            } finally {
                stakeOpenInProgress = false;
                if (button) button.disabled = false;
            }
        }

        async function acceptStakeChallenge(challengeId, gameId, stake) {
            if (activeUser.isGuest || !activeUser.id) {
                throw new Error('Please log in to accept real-money 1v1 challenges.');
            }
            const client = getSupabaseAuthClient();
            if (!client) throw new Error('Could not reach the server. Check your connection and try again.');

            const storageKey = `oddzone-pending-stake-accept:${activeUser.id}:${challengeId}`;
            const requestId = getOrCreateStakeRequestId(storageKey);
            const { data, error } = await client.rpc('accept_duel_challenge', {
                p_challenge_id: String(challengeId),
                p_request_id: requestId
            });
            if (error) {
                if (isChallengeUnavailableError(error)) {
                    if (typeof window.loadPendingBets === 'function') {
                        await window.loadPendingBets('That challenge was already accepted or closed. The list is up to date.');
                    }
                    throw new Error('That challenge was already accepted or closed. Check Open 1v1 Challenges for current matches.');
                }
                throw error;
            }

            const balance = Number(data?.balance);
            const payout = Number(data?.payout);
            const confirmedStake = Number(data?.stake);
            const confirmedGameId = String(data?.game_id || '');
            const game = GAME_CATALOG.find(candidate => candidate.id === confirmedGameId);
            if (!data?.challenge_id || !Number.isFinite(balance) || !Number.isFinite(payout)
                || !Number.isSafeInteger(confirmedStake) || !data?.opponent_id || !game) {
                throw new Error('The server did not return a complete challenge acceptance confirmation.');
            }

            localStorage.removeItem(storageKey);
            userWalletBalance = balance;
            updateWalletDisplay();
            selectedGameId = confirmedGameId;
            selectedGameTitle = game.title;
            selectedGameUrl = game.path;
            selectStakeAmount(confirmedStake);
            activeStakeChallenge = {
                id: data.challenge_id,
                sharedMatchId: String(challengeId),
                myChallengeId: String(data.challenge_id),
                gameId: game.id,
                gameTitle: game.title,
                stake: confirmedStake,
                payout,
                status: data.status || 'queued',
                opponentId: data.opponent_id,
                opponentName: data.opponent_name || 'Opponent',
                opponentAvatar: data.opponent_avatar || ''
            };
            // The accepter is the guest (seat 1). The creator of this challenge
            // is the other participant — our own opponent_id — so record it as
            // the creator rather than letting buildGameQuery guess.
            activeStakeChallenge.creatorId = data.opponent_id ? String(data.opponent_id) : null;

            if (game.id === '8ball') {
                activeStakeChallenge.opponentScoreWaiting = true;
                closeGameOptions();
                closeMatchmakingModal();
                launchGameModule('stake');
                return;
            }
            beginDuelSearch(activeStakeChallenge);
        }

        // Pair the accepter with the existing stake challenge. The pool module
        // then loads the persistent table and enforces the saved turn in SQL.
        async function startPairedAsyncDuel(challengeId) {
            if (activeUser.isGuest || !activeUser.id) {
                throw new Error('Please log in to accept real-money 1v1 challenges.');
            }
            const client = getSupabaseAuthClient();
            if (!client) throw new Error('Could not reach the server. Check your connection and try again.');

            // The original challenge identifies the shared pool table. The
            // accepter's reciprocal challenge remains the settlement row.
            const token = String(challengeId);
            const { data, error } = await client.rpc('join_async_duel', {
                p_challenge_id: String(challengeId),
                p_match_id: token
            });
            if (error) throw error;
            if (!data || !Number.isFinite(Number(data.balance)) || !Number.isFinite(Number(data.payout))) {
                throw new Error('The server did not return a complete duel confirmation.');
            }

            const gameId = String(data.game_id || '8ball');
            const game = GAME_CATALOG.find(candidate => candidate.id === gameId);
            userWalletBalance = Number(data.balance);
            updateWalletDisplay();
            selectedGameId = gameId;
            selectedGameTitle = (game && game.title) || gameId;
            if (game) selectedGameUrl = game.path;
            selectStakeAmount(Number(data.stake));

            activeStakeChallenge = {
                id: String(data.challenge_id || challengeId),
                sharedMatchId: String(challengeId),
                myChallengeId: String(data.challenge_id || ''),
                gameId,
                gameTitle: selectedGameTitle,
                stake: Number(data.stake),
                payout: Number(data.payout),
                status: data.status || 'queued',
                opponentId: data.opponent_id || null,
                opponentName: data.opponent_name || 'Opponent',
                opponentAvatar: data.opponent_avatar || '',
                creatorId: data.opponent_id ? String(data.opponent_id) : null,
                opponentScoreWaiting: true,
                asyncRunId: token
            };

            closeMatchmakingModal();
            launchGameModule('stake');
        }

// ═══════════════════════════════════════════════════════════════════
        // Find-or-create matchmaking
        //
        //   beginDuelSearch()   claim_duel_opponent() -> matched | queued
        //   timer expires       begin_solo_play()     -> launch solo game
        //   realtime 'matched'  the deferred duel resolves and the result card shows
        //
        // The search window is deliberately randomised between 5 and 10
        // seconds. A fixed duration would mean every player in a quiet lobby
        // finishes searching at the same instant, so the fallback would always
        // fire in lockstep.
        // ═══════════════════════════════════════════════════════════════════
        // Stake-and-play-solo is the counterpart to that window: when nobody
        // claims the challenge it is played immediately, and the score waits
        // for a later opponent instead of a ticking clock.
        const DUEL_SEARCH_MIN_MS = 5000;
        const DUEL_SEARCH_MAX_MS = 10000;
        let activeDuelSearch = null; // { challengeId, startedAt, duration, timer, resolved }
        let duelChannel = null;

        function setMatchmakingText(title, sub) {
            const t = document.getElementById('matchmaking-status-title');
            const s = document.getElementById('matchmaking-status-sub');
            if (t && title) t.textContent = title;
            if (s && sub) s.textContent = sub;
        }

        function showSearchBar(visible) {
            const bar = document.getElementById('matchmaking-search-bar');
            if (bar) bar.classList.toggle('hidden', !visible);
        }

        function setSearchProgress(fraction) {
            const fill = document.getElementById('matchmaking-search-fill');
            if (fill) fill.style.width = `${Math.max(0, Math.min(100, fraction * 100))}%`;
        }

        function showOpponentCard(opts) {
            const card = document.getElementById('matchmaking-opponent-card');
            const nameEl = document.getElementById('matchmaking-opponent-name');
            const statusEl = document.getElementById('matchmaking-opponent-status');
            const avatarEl = document.getElementById('matchmaking-opponent-avatar');
            if (!card) return;
            card.classList.remove('hidden');
            if (nameEl) nameEl.textContent = opts.name || 'Opponent';
            if (statusEl && opts.status) statusEl.textContent = opts.status;
            if (avatarEl) {
                if (opts.avatar) {
                    // The avatar URL is user-controlled text, so quotes are
                    // escaped before it goes into an inline style value.
                    avatarEl.style.backgroundImage = `url("${String(opts.avatar).replace(/"/g, '&quot;')}")`;
                    avatarEl.style.backgroundSize = 'cover';
                    avatarEl.style.backgroundPosition = 'center';
                    avatarEl.innerHTML = '';
                } else {
                    avatarEl.style.backgroundImage = 'none';
                    avatarEl.innerHTML = '<i class="fa-solid fa-user text-slate-500"></i>';
                }
            }
        }

        function hideOpponentCard() {
            document.getElementById('matchmaking-opponent-card')?.classList.add('hidden');
        }

        // Kick off the 5-10 second search window for a freshly opened challenge.
        async function beginDuelSearch(challenge) {
            if (!challenge || !challenge.id) return;
            stopDuelSearch();

            const modal = document.getElementById('matchmaking-modal');
            const homeBtn = document.getElementById('matchmaking-home-btn');
            const doneBtn = document.getElementById('matchmaking-done-btn');
            const playMoreBtn = document.getElementById('matchmaking-play-more-btn');
            const breakdown = document.getElementById('matchmaking-score-breakdown');
            const retryBtn = document.getElementById('matchmaking-retry-score-btn');
            if (modal) modal.classList.remove('hidden');
            // SEARCHING: "Go to Home" only. The refund button appears once an
            // opponent is actually paired (onDuelOpponentFound).
            setMatchmakingActionButtons({ cancel: false });
            if (homeBtn) homeBtn.classList.remove('hidden');
            if (doneBtn) doneBtn.classList.add('hidden');
            if (playMoreBtn) playMoreBtn.classList.add('hidden');
            if (breakdown) breakdown.classList.add('hidden');
            if (retryBtn) retryBtn.classList.add('hidden');
            hideOpponentCard();
            setMatchmakingText(
                'Searching for Opponent...',
                `Looking for a player at ${challenge.gameTitle || challenge.gameId} for ₦${Number(challenge.stake).toLocaleString()}`
            );
            showSearchBar(true);
            setSearchProgress(0);

            const duration = DUEL_SEARCH_MIN_MS
                + Math.floor(Math.random() * (DUEL_SEARCH_MAX_MS - DUEL_SEARCH_MIN_MS + 1));

            const search = {
                challengeId: challenge.id,
                startedAt: Date.now(),
                duration,
                timer: null,
                resolved: false
            };
            activeDuelSearch = search;

            // requestAnimationFrame so the bar tracks real elapsed time rather
            // than drifting behind a fixed interval on a slow device.
            const tick = () => {
                if (activeDuelSearch !== search) return;
                const fraction = (Date.now() - search.startedAt) / search.duration;
                setSearchProgress(fraction);
                if (fraction < 1) requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);

            search.timer = setTimeout(() => onDuelSearchExpired(search), duration);

            // Ask the database whether anyone is already waiting. The UPDATE
            // inside this RPC is what realtime pushes to their dashboard.
            try {
                const client = getSupabaseAuthClient();
                const { data, error } = await runWithFreshSupabaseSession(client, () => client.rpc(
                    'claim_duel_opponent',
                    { p_challenge_id: challenge.id }
                ));
                if (error) throw error;
                if (data && data.matched) {
                    onDuelOpponentFound({
                        challenge_id: data.challenge_id,
                        opponent_id: data.opponent_id,
                        opponent_name: data.opponent_name,
                        opponent_avatar: data.opponent_avatar
                    }, challenge);
                }
            } catch (e) {
                console.warn('claim_duel_opponent failed:', e);
                // Not fatal. The timer still runs, so the worst case is the solo
                // fallback, and realtime can still deliver a late match.
                setMatchmakingText(
                    'Searching for Opponent...',
                    'Matchmaking is reconnecting. You will play solo if nobody joins.'
                );
            }
        }

        function stopDuelSearch() {
            if (!activeDuelSearch) return;
            clearTimeout(activeDuelSearch.timer);
            activeDuelSearch.resolved = true;
            activeDuelSearch = null;
        }

        // Someone was found before the timer ran out.
        function onDuelOpponentFound(opponent, challenge) {
            if (activeDuelSearch && activeDuelSearch.resolved) return;
            const target = challenge || activeStakeChallenge;
            // Ignore a push about a challenge that is not the one on screen.
            if (activeDuelSearch && target && activeDuelSearch.challengeId !== target.id) return;
            if (!target || target.matchIntroStarted) return;
            target.matchIntroStarted = true;
            stopDuelSearch();

            showSearchBar(false);
            setSearchProgress(1);
            // PAIRED: the match exists now, so cancelling it is a real action
            // again. NOTE: cancel_duel() still refuses a 'matched' row, so this
            // button resolves to "Challenge not cancelled" for a settled
            // pairing -- but it must be VISIBLE here, which is what the match
            // screen is meant to show once an opponent is found.
            setMatchmakingActionButtons({ cancel: true });
            showOpponentCard({
                name: opponent.opponent_name || 'Opponent',
                avatar: opponent.opponent_avatar || '',
                status: 'Opponent found!'
            });
            setMatchmakingText('Opponent Found!', 'Starting your match in 4 seconds...');
            if (target) {
                target.opponentId = opponent.opponent_id || null;
                const sharedPoolChallengeId = opponent.challenge_id
                    || (opponent.game_id === POOL_MATCH_GAME ? opponent.id : null);
                if (target.gameId === POOL_MATCH_GAME && sharedPoolChallengeId) {
                    target.sharedMatchId = String(sharedPoolChallengeId);
                    target.myChallengeId = String(target.id);
                    target.opponentScoreWaiting = true;
                    target.creatorId = opponent.opponent_id ? String(opponent.opponent_id) : null;
                }
            }

            // Both sides have to be in the game. A player who was already
            // playing keeps playing; the searching player launches now.
            //
            // The token check is load-bearing. This callback fires 900ms after
            // the pairing, and nothing stopped it from running if the player had
            // already moved on -- starting a new duel, or dismissing this one.
            // Without the check, the stale timer closed the NEW duel's modal
            // and cancelled its search shortly after it opened.
            const token = activeStakeChallenge;
            setTimeout(() => {
                if (activeStakeChallenge !== token || token !== target) return;
                closeMatchmakingModal();
                if (target && selectedGameId !== target.gameId) {
                    selectedGameId = target.gameId;
                    const entry = GAME_CATALOG.find(g => g.id === target.gameId);
                    selectedGameTitle = target.gameTitle || (entry && entry.title) || target.gameId;
                }
                launchGameModule('stake');
            }, 4000);
        }

        /* ══════════════════════════════════════════════════════════════
         * 8-BALL POOL: AUTO-MATCH ON OPEN
         *
         * Opening Pool first resumes this player's saved turn. Otherwise the
         * player accepts an open same-stake pool challenge or stakes a new one
         * and begins Turn 1 immediately. A saved turn stays open for matchmaking
         * while the player can return to the lobby and check status later.
         * ══════════════════════════════════════════════════════════════ */
        const POOL_MATCH_GAME = '8ball';
        const POOL_ROOM_STALE_MINUTES = 30;
        let poolStatusChallengeId = null;

        function poolGuestToken() {
            return `g:${activeUser?.id || 'guest'}-${Date.now().toString(36)}`;
        }

        // A free-form friendly code ("Take Turns" panel) is never someone's
        // stake challenge: its challenge_id is not a uuid.
        function isStakeChallengeId(value) {
            return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || ''));
        }

        // Read Player A's FINISHED run for a challenge: `{score, shots, balls,
        // locked}`. This is the only thing Device B needs from Player A -- the
        // starting ball layout and the score to beat. Nothing here is a turn,
        // a seat or a live board, so B can play its own run uninterrupted.
        async function fetchPoolRun(challengeId) {
            const client = getSupabaseAuthClient();
            if (!client || !challengeId) return null;
            const id = String(challengeId);
            try {
                // Same key fallback as the engine: challenge id first, then code
                // (real rows on this project often carry a NULL `code`).
                let data = null, lastError = null;
                for (const column of ['challenge_id', 'code']) {
                    const { data: found, error } = await client
                        .from('pool_matches')
                        .select('challenge_id,state,status,score,shots')
                        .eq(column, id)
                        .maybeSingle();
                    if (error) { lastError = error; continue; }
                    if (found) { data = found; lastError = null; break; }
                }
                if (lastError) throw lastError;
                const state = (data && data.state) || null;
                if (!state || !Array.isArray(state.balls)) return null;
                const score = Number(data.score ?? state.score ?? 0) || 0;
                return {
                    score: Math.max(0, Math.floor(score)),
                    shots: Math.max(0, Math.floor(Number(data.shots ?? state.shots ?? 0) || 0)),
                    balls: state.balls,
                    // Lowercase on this project, so compare case-insensitively.
                    locked: state.locked === true || String(data.status || '').toUpperCase() === 'COMPLETED'
                };
            } catch (error) {
                console.warn('Could not load the rival pool run:', error);
                return null;
            }
        }

        // Find an OPEN CHALLENGE -- Player A's FINISHED run, nobody in seat 1.
        //
        // A room that is still ACTIVE is a run in progress on someone else's
        // device: joining it would be joining a live board mid-play, which is
        // exactly the hotseat shape this must not have. Only a completed run
        // with an empty second seat is a challenge another player can accept.
        async function claimOpenPoolRoom(client) {
            const freshAfter = new Date(Date.now() - POOL_ROOM_STALE_MINUTES * 60000).toISOString();
            let rooms = [];
            try {
                // Status is stored LOWERCASE on this project ('completed'), and a
                // previous filter on 'COMPLETED' silently matched nothing.
                // PostgREST `in` is case-sensitive, so both casings are listed.
                const { data, error } = await client
                    .from('pool_matches')
                    .select('challenge_id,code,status,turn,state,score,shots,created_at')
                    .in('status', ['completed', 'COMPLETED', 'waiting', 'WAITING'])
                    .gte('created_at', freshAfter)
                    .order('created_at', { ascending: true })
                    .limit(25);
                if (error) throw error;
                rooms = data || [];
            } catch (error) {
                console.warn('Pool auto-match lookup failed:', error);
                return null;
            }

            const me = String(activeUser?.id || '');
            const myName = String(activeUser?.name || 'Player');
            for (const room of rooms) {
                const state = room.state || {};
                const seats = state.seats || {};
                const currentGuest = seats[1];
                // A challenge that has already been accepted is not open: the
                // second seat holds a real player's token, not the placeholder.
                if (currentGuest && currentGuest !== 'Challenger') continue;
                // The seat labels carry the host's display name, written by
                // createAsyncMatch(); a player must never match into their
                // own room. `stake_challenges.user_id` (the creator) is the
                // authoritative owner when it is a real stake challenge.
                if (seats[0] === myName) continue;
                // Only a FINISHED run is a challenge: a live one is someone
                // still playing on their own device.
                const status = String(room.status || '').toUpperCase();
                if (status !== 'COMPLETED' && !(state.locked === true)) continue;
                if (isStakeChallengeId(room.challenge_id)) {
                    try {
                        const { data: owner } = await client
                            .from('stake_challenges')
                            .select('user_id')
                            .eq('id', room.challenge_id)
                            .maybeSingle();
                        if (owner && String(owner.user_id) === me) continue;
                    } catch (error) { /* unreadable owner: allow the claim */ }
                }
                // No seat is taken: joining is a claim of the OPEN CHALLENGE,
                // not a place in a shared room. Player A's row is never moved
                // into a two-seat match -- B plays on B's own device and only
                // the final scores are compared.
                const guestToken = poolGuestToken();
                const nextState = Object.assign({}, state, {
                    seats: Object.assign({}, seats, { 0: seats[0] || 'Host', 1: guestToken })
                });
                const claimed = await claimPoolSeat(client, room, nextState);
                if (!claimed) continue;   // someone else took it first
                // Player A's run travels with the claim: the stored score is the
                // target and the stored ball layout is the table Player B starts
                // on. Neither is a turn or a live seat -- B plays its own run.
                return {
                    matchId: String(room.code), challengeId: String(room.challenge_id),
                    seat: 1, guestToken,
                    opponentName: seats[0] || 'Challenger',
                    run: {
                        score: Math.max(0, Math.floor(Number(room.score ?? state.score ?? 0) || 0)),
                        shots: Math.max(0, Math.floor(Number(room.shots ?? state.shots ?? 0) || 0)),
                        balls: Array.isArray(state.balls) ? state.balls : null,
                        locked: true
                    }
                };
            }
            return null;
        }

        // If a network error makes the conditional update unusable, fall back
        // to an unconditional one -- but never treat a zero-row result as a win.
        async function claimPoolSeat(client, room, nextState) {
            try {
                const { error } = await client
                    .from('pool_matches')
                    .update({ state: nextState, status: 'ACTIVE' })
                    // Re-assert the room is still the free one we read; a losing
                    // racer matches zero rows instead of stealing the seat.
                    .eq('challenge_id', room.challenge_id)
                    .eq('status', room.status)
                    .eq('code', room.code);
                if (error) throw error;
                return true;
            } catch (error) {
                console.warn('Conditional pool seat claim failed, retrying:', error);
            }
            try {
                const { error } = await client
                    .from('pool_matches')
                    .update({ state: nextState, status: 'ACTIVE' })
                    .eq('challenge_id', room.challenge_id);
                if (error) throw error;
                return true;
            } catch (retryError) {
                console.warn('Pool room claim failed:', retryError);
                return false;
            }
        }

        function showPoolLobbyStatus(title, sub, challengeId = null) {
            document.getElementById('game-arena-modal')?.classList.add('hidden');
            poolStatusChallengeId = challengeId ? String(challengeId) : null;
            document.getElementById('matchmaking-modal')?.classList.remove('hidden');
            showSearchBar(false);
            hideOpponentCard();
            setMatchmakingText(title, sub);
            document.getElementById('matchmaking-play-more-btn')?.classList.add('hidden');
            document.getElementById('matchmaking-done-btn')?.classList.remove('hidden');
            document.getElementById('matchmaking-home-btn')?.classList.remove('hidden');
            // This lobby screen only ever reports on a match that already has
            // an opponent or a saved result -- never a live search -- so the
            // refund button is meaningless here. Hidden unconditionally.
            setMatchmakingActionButtons({ cancel: false });
        }

        /* The matchmaking screen shows exactly one sensible set of actions per
         * state:
         *   searching  -> "Go to Home" only. There is nobody to cancel against
         *                 until the match pairs, so offering a refund here was
         *                 both misleading and a dead end.
         *   paired     -> the match exists and can still be refunded.
         *   result     -> Back to Lobby / Go to Home.
         * Everything defaults to hidden, so a state that forgets to opt in is
         * never left showing a button it should not.
         */
        function setMatchmakingActionButtons({ cancel = false } = {}) {
            const cancelBtn = document.getElementById('matchmaking-cancel-btn');
            if (cancelBtn) cancelBtn.classList.toggle('hidden', !cancel);
            // The standalone "Check Game Status" button was removed from this
            // screen entirely; it only ever made sense on the 8-Ball lobby
            // status card, which has its own check affordance.
            const checkBtn = document.getElementById('matchmaking-check-pool-btn');
            if (checkBtn) checkBtn.classList.add('hidden');
        }

        // "Check Game Status" is a deliberate request for the LIVE row, not for
        // whatever this page last saw. It bypasses every cache (PostgREST's
        // HTTP cache, the browser's, and the in-flight dedupe in the Supabase
        // client) and re-reads pool_matches from the server, then drives the UI
        // from that answer: it is my turn -> arena; their turn -> waiting; the
        // rack finished -> the result.
        //
        // The old path went straight through openPoolMatchmaking(), which reads
        // with the normal cacheable client. On a phone with a warm HTTP cache
        // that returned the pre-hand-off row, so the player kept seeing
        // "Waiting for <rival>" while their turn was actually live.
        function checkPoolGameStatusFromLobby() {
            const challengeId = poolStatusChallengeId;
            if (!challengeId) {
                setStakeErr('No saved 8-Ball match to check yet. Start or join a match first.');
                return;
            }
            const btn = document.getElementById('matchmaking-check-pool-btn');
            if (btn && btn.disabled) return;
            if (btn) {
                btn.disabled = true;
                btn.textContent = 'Checking…';
            }
            document.getElementById('matchmaking-modal')?.classList.remove('hidden');
            showPoolLobbyStatus('Checking match status…', 'Reading your live 8-Ball turn from the server…', challengeId);
            const restore = () => {
                const button = document.getElementById('matchmaking-check-pool-btn');
                if (button) {
                    button.disabled = false;
                    button.textContent = 'Check Game Status';
                    button.classList.toggle('hidden', !poolStatusChallengeId);
                }
            };
            void checkPoolStatusNow(challengeId)
                .catch(error => {
                    console.error('Could not check the pool match status:', error);
                    showPoolLobbyStatus(
                        'Pool match unavailable',
                        error?.message || 'Could not reach the server. Tap Check Game Status to retry.',
                        challengeId
                    );
                })
                .finally(restore);
        }

        // A pool_matches read that cannot be served from any cache.
        async function fetchPoolMatchFresh(client, challengeId) {
            const { data, error } = await client
                .from('pool_matches')
                .select('*')
                .or(`player_a_challenge_id.eq.${challengeId},player_b_challenge_id.eq.${challengeId}`)
                .order('created_at', { ascending: false })
                .limit(1)
                .setHeader('Cache-Control', 'no-cache');
            if (error) throw error;
            return (data && data[0]) || null;
        }

        // Same live read, by the SHARED match id (what the turn notifications
        // carry), used by the banner countdown.
        async function fetchPoolMatchBySharedId(client, matchId) {
            const { data, error } = await client
                .from('pool_matches')
                .select('*')
                .eq('challenge_id', String(matchId))
                .maybeSingle()
                .setHeader('Cache-Control', 'no-cache');
            if (error) throw error;
            return data || null;
        }

        // My seat in a pool_matches row, or -1 when this player is not in it.
        function poolRowSeatForMe(row, myId = String(activeUser?.id || '')) {
            if (!row) return -1;
            if (String(row.player_a_id) === myId) return 0;
            if (String(row.player_b_id) === myId) return 1;
            return -1;
        }

        function poolRowIsFinished(row) {
            const status = String(row?.status || '').toLowerCase();
            return status === 'completed'
                || (row?.pending_winner_seat != null && !!row?.player_b_id);
        }

        function poolRowIsActive(row) {
            return String(row?.status || '').toLowerCase() === 'active';
        }

        async function isPendingPoolChallenge(client, challengeId) {
            if (!client || !challengeId || !activeUser?.id) return false;
            const { data, error } = await client
                .from('stake_challenges')
                .select('id, status, settled_at, refund_amount')
                .eq('id', String(challengeId))
                .eq('user_id', activeUser.id)
                .maybeSingle()
                .setHeader('Cache-Control', 'no-cache');
            if (error) throw error;
            return Boolean(data
                && ['playing', 'queued'].includes(String(data.status || '').toLowerCase())
                && !data.settled_at
                && data.refund_amount == null);
        }

        async function keepCurrentPoolTurnNotifications(rows) {
            const notifications = Array.isArray(rows) ? rows : [];
            const turnRows = notifications.filter(isPoolTurnNotification);
            if (!turnRows.length) return notifications;

            const challengeIds = [...new Set(turnRows.map(row => String(row.challenge_id || '')).filter(Boolean))];
            if (!challengeIds.length) return notifications.filter(row => !isPoolTurnNotification(row));

            const client = getSupabaseAuthClient();
            if (!client) return notifications.filter(row => !isPoolTurnNotification(row));
            const [seatARows, seatBRows] = await Promise.all([
                client.from('pool_matches')
                    .select('challenge_id,player_a_id,player_b_id,player_a_challenge_id,player_b_challenge_id,current_turn,turn_number,status,pending_winner_seat')
                    .in('player_a_challenge_id', challengeIds)
                    .setHeader('Cache-Control', 'no-cache'),
                client.from('pool_matches')
                    .select('challenge_id,player_a_id,player_b_id,player_a_challenge_id,player_b_challenge_id,current_turn,turn_number,status,pending_winner_seat')
                    .in('player_b_challenge_id', challengeIds)
                    .setHeader('Cache-Control', 'no-cache')
            ]);
            if (seatARows.error) throw seatARows.error;
            if (seatBRows.error) throw seatBRows.error;

            const matchesByChallenge = new Map();
            [...(seatARows.data || []), ...(seatBRows.data || [])].forEach(match => {
                if (match.player_a_challenge_id) matchesByChallenge.set(String(match.player_a_challenge_id), match);
                if (match.player_b_challenge_id) matchesByChallenge.set(String(match.player_b_challenge_id), match);
            });

            const validMatches = turnRows.map(notification => {
                const challengeId = String(notification.challenge_id || '');
                const match = matchesByChallenge.get(challengeId);
                if (!match || !match.player_b_id || poolRowIsFinished(match) || !poolRowIsActive(match)) return null;
                const seat = poolRowSeatForMe(match);
                const ownChallengeId = seat === 0
                    ? match.player_a_challenge_id
                    : seat === 1 ? match.player_b_challenge_id : null;
                if (String(ownChallengeId || '') !== challengeId || Number(match.current_turn) !== seat) return null;
                return {
                    challengeId,
                    notification: {
                        ...notification,
                        match_id: String(match.challenge_id),
                        turn_number: match.turn_number ?? match.turn
                    }
                };
            }).filter(Boolean);
            const candidateIds = [...new Set(validMatches.map(item => item.challengeId))];
            const { data: challenges, error: challengeError } = candidateIds.length
                ? await client.from('stake_challenges')
                    .select('id, status, settled_at, refund_amount')
                    .eq('user_id', activeUser.id)
                    .in('id', candidateIds)
                    .setHeader('Cache-Control', 'no-cache')
                : { data: [], error: null };
            if (challengeError) throw challengeError;
            const pendingChallengeIds = new Set((challenges || [])
                .filter(challenge => ['playing', 'queued'].includes(String(challenge.status || '').toLowerCase())
                    && !challenge.settled_at && challenge.refund_amount == null)
                .map(challenge => String(challenge.id)));
            const currentTurnByChallenge = new Map(validMatches
                .filter(item => pendingChallengeIds.has(item.challengeId))
                .map(item => [item.challengeId, item.notification]));
            return notifications.flatMap(notification => {
                if (!isPoolTurnNotification(notification)) return [notification];
                const current = currentTurnByChallenge.get(String(notification.challenge_id || ''));
                return current ? [current] : [];
            });
        }

        // The user's "Check Game Status" / "Your Turn" click, resolved against
        // a FRESH row. This is the single place that decides what the arena
        // does next, so the banner tap and the lobby button cannot disagree.
        async function checkPoolStatusNow(challengeId) {
            const id = String(challengeId || '');
            if (!id) throw new Error('No saved 8-Ball match to check.');
            const client = getSupabaseAuthClient();
            if (!client || !activeUser?.id) throw new Error('Sign in to check your 8-Ball match.');
            const row = await fetchPoolMatchFresh(client, id);
            closeAllChallenges();
            if (!row) {
                showPoolLobbyStatus(
                    'Pool match unavailable',
                    'This match could not be found. Refresh My Games or check your connection.',
                    id
                );
                return null;
            }
            const seat = poolRowSeatForMe(row);
            const myChallengeId = seat === 1 ? row.player_b_challenge_id : row.player_a_challenge_id;
            const opponentJoined = !!row.player_b_id;
            const myTurn = seat >= 0 && Number(row.current_turn) === seat;
            if (poolRowIsFinished(row)) {
                // The rack is decided: refresh the lobby card and stop offering
                // a turn that no longer exists.
                showPoolLobbyStatus(
                    'Match complete',
                    row.winner_id && String(row.winner_id) === String(activeUser.id)
                        ? 'You won this 8-Ball match. The result is on My Games.'
                        : 'This 8-Ball match has finished. The result is on My Games.',
                    myChallengeId ? String(myChallengeId) : id
                );
                renderActiveChallenges();
                return { row, seat, myTurn: false, finished: true };
            }
            if (!opponentJoined) {
                showPoolLobbyStatus(
                    'Result Waiting for Rival',
                    'Your 8-ball result is saved. The match will settle when a rival accepts the challenge.',
                    myChallengeId ? String(myChallengeId) : id
                );
                return { row, seat, myTurn, finished: false };
            }
            if (!myTurn) {
                const opponentId = seat === 0 ? row.player_b_id : row.player_a_id;
                // A failed profile read must not turn this into a dead click:
                // the "waiting" card is shown either way.
                const profile = await fetchOpponentProfile(opponentId).catch(() => ({ name: 'Opponent' }));
                showPoolLobbyStatus(
                    `Waiting for ${profile.name === 'Opponent' ? 'your rival' : profile.name}`,
                    'Your pool table is saved. You will be notified the moment your next turn is ready.',
                    myChallengeId ? String(myChallengeId) : id
                );
                return { row, seat, myTurn: false, finished: false };
            }
            // It is my turn RIGHT NOW. Launch immediately -- no second read, no
            // waiting screen, no banner tap.
            await launchPoolTurnFromRow(row, seat, myChallengeId);
            return { row, seat, myTurn: true, finished: false };
        }

        // Open the shared table for this player's seat, driven by a row we just
        // read fresh. Kept separate from openPoolMatchmaking() so a status
        // check never falls through to "start a new challenge".
        async function launchPoolTurnFromRow(row, seat, myChallengeId) {
            const challengeId = String(myChallengeId || (seat === 1 ? row.player_b_challenge_id : row.player_a_challenge_id));
            const opponentId = seat === 0 ? row.player_b_id : row.player_a_id;
            activeStakeChallenge = {
                id: challengeId,
                sharedMatchId: String(row.challenge_id),
                myChallengeId: challengeId,
                gameId: POOL_MATCH_GAME,
                gameTitle: '8-Ball Pool',
                status: 'matched',
                opponentName: 'Opponent',
                opponentId: opponentId || null,
                opponentScoreWaiting: seat === 1
            };
            selectedGameId = POOL_MATCH_GAME;
            selectedGameTitle = '8-Ball Pool';
            poolStatusChallengeId = challengeId;
            // Keep a live baseline for the banner's 5-minute countdown, and
            // clear any stale "waiting" banner from the previous turn.
            poolTurnBaselineByMatch = poolTurnBaselineByMatch || {};
            poolTurnBaselineByMatch[String(row.challenge_id)] = poolTurnStartedAt(row);
            hidePoolTurnToast();
            closeMatchmakingModal();
            launchGameModule('stake');
            void fetchOpponentProfile(opponentId).then(profile => {
                if (activeStakeChallenge?.id === challengeId) {
                    activeStakeChallenge.opponentName = profile.name || 'Opponent';
                }
            }).catch(error => console.warn('Could not load the pool opponent name:', error));
        }

        async function openPoolMatchmaking(challengeId = null) {
            const client = getSupabaseAuthClient();
            if (!client || !activeUser?.id) {
                // Nobody to match with and nobody to bank a score for: a plain
                // practice rack is the honest option, not a waiting room.
                launchGameModule('free');
                return;
            }

            // A match this player already owns: resolve it against a FRESH row
            // so a warm HTTP cache can never keep the player on a stale
            // "waiting" state when their turn has already begun.
            if (challengeId) {
                const resolved = await checkPoolStatusNow(challengeId);
                if (resolved) return;
                showPoolLobbyStatus(
                    'Pool match unavailable',
                    'This match could not be found. Refresh My Games or check your connection.',
                    challengeId
                );
                return;
            }

            let turnMatch;
            try {
                turnMatch = await findPoolTurnMatch(client, challengeId);
            } catch (error) {
                console.error('Could not check for a saved pool turn:', error);
                setStakeErr(error?.message || 'Could not load your saved pool match.');
                return;
            }
            if (turnMatch) {
                if (!turnMatch.opponentJoined && turnMatch.status === 'waiting') {
                    showPoolLobbyStatus('Result Waiting for Rival', 'Your 8-ball result is saved. The match will settle when a rival accepts the challenge.', turnMatch.myChallengeId);
                    return;
                }
                if (!turnMatch.myTurn) {
                    showPoolLobbyStatus(
                        turnMatch.opponentJoined ? `Waiting for ${turnMatch.opponentName}` : 'Searching for Opponent',
                        turnMatch.opponentJoined
                            ? 'Your pool table is saved. You will be notified when your next turn is ready.'
                            : 'Your turn is saved. Keep playing later or check back from My Games.',
                        turnMatch.myChallengeId
                    );
                    return;
                }
                activeStakeChallenge = {
                    id: turnMatch.myChallengeId,
                    sharedMatchId: turnMatch.challengeId,
                    myChallengeId: turnMatch.myChallengeId,
                    gameId: POOL_MATCH_GAME,
                    gameTitle: '8-Ball Pool',
                    status: 'matched',
                    opponentName: turnMatch.opponentName,
                    opponentScoreWaiting: turnMatch.seat === 1
                };
                selectedGameId = POOL_MATCH_GAME;
                selectedGameTitle = '8-Ball Pool';
                launchGameModule('stake');
                return;
            }
            if (challengeId) {
                showPoolLobbyStatus(
                    'Pool match unavailable',
                    'This match could not be found. Refresh My Games or check your connection.',
                    challengeId
                );
                return;
            }

            const stake = STAKE_PRESETS.includes(Number(selectedStakeAmount))
                ? Number(selectedStakeAmount)
                : MIN_STAKE;
            let openChallenge;
            try {
                openChallenge = await findOpenPoolTurnChallenge(client, stake);
            } catch (error) {
                console.error('Could not search for an open saved pool challenge:', error);
                setStakeErr(error?.message || 'Could not search open 8-Ball challenges.');
                return;
            }
            if (openChallenge) {
                try {
                    await acceptStakeChallenge(openChallenge.id, POOL_MATCH_GAME, openChallenge.stake);
                } catch (error) {
                    console.error('Could not accept the saved pool challenge:', error);
                    setStakeErr(error?.message || 'Could not join the open 8-Ball match.');
                }
                return;
            }

            async function findPoolTurnMatch(client, challengeId = null) {
                const me = String(activeUser?.id || '');
                if (!me) return null;
                // Only columns that exist on pool_matches are selected (the
                // table has no updated_at). `select('*')` keeps this working
                // even when an environment is missing one of the optional
                // turn columns.
                let query = client
                    .from('pool_matches')
                    .select('*')
                    .in('status', ['active', 'ACTIVE', 'searching', 'SEARCHING', 'waiting', 'WAITING']);
                query = challengeId
                    ? query.or(`player_a_challenge_id.eq.${challengeId},player_b_challenge_id.eq.${challengeId}`)
                    : query.or(`player_a_id.eq.${me},player_b_id.eq.${me}`);
                const { data, error } = await query
                    .order('created_at', { ascending: false })
                    .limit(25);
                if (error) {
                    throw error;
                }
                const matches = (data || []).map(row => {
                    const seat = String(row.player_a_id) === me ? 0 : (String(row.player_b_id) === me ? 1 : 0);
                    return { row, seat, status: String(row.status).toLowerCase(), opponentJoined: !!row.player_b_id, myTurn: Number(row.current_turn) === seat };
                });
                const match = matches.find(item => item.opponentJoined && item.myTurn) || matches[0];
                if (!match) return null;
                const { row, seat, status, opponentJoined, myTurn } = match;
                const myChallengeId = seat === 0 ? row.player_a_challenge_id : row.player_b_challenge_id;
                if (!myChallengeId) throw new Error('Pool turn data is incomplete. Apply the latest Supabase migration, then reload.');
                const opponentId = seat === 0 ? row.player_b_id : row.player_a_id;
                const opponentProfile = opponentJoined ? await fetchOpponentProfile(opponentId) : null;
                return {
                    challengeId: String(row.challenge_id),
                    myChallengeId: String(myChallengeId),
                    seat,
                    myTurn,
                    status,
                    opponentJoined,
                    opponentName: opponentProfile?.name || 'Opponent'
                };
            }

            // Open a stake challenge and let the host play immediately, even
            // before a rival accepts. Turns then alternate on the saved table.
            try { await startPoolSoloRun(); }
            catch (error) {
                console.warn('Could not open a pool challenge:', error);
                // The server is unreachable: a private rack still beats a dead
                // waiting screen, even though there is no score to bank.
                selectedGameId = POOL_MATCH_GAME;
                selectedGameTitle = '8-Ball Pool';
                try { launchGameModule('free'); } catch (e) {}
            }
        }

        async function findOpenPoolTurnChallenge(client, stake) {
            const me = String(activeUser?.id || '');
            const { data: challenges, error: challengeError } = await client
                .from('stake_challenges')
                .select('id, stake, created_at')
                .eq('game_id', POOL_MATCH_GAME)
                .eq('stake', stake)
                .eq('status', 'queued')
                .is('opponent_id', null)
                .is('settled_at', null)
                .is('refund_amount', null)
                .neq('user_id', me)
                .order('created_at', { ascending: true })
                .limit(25);
            if (challengeError) throw challengeError;
            if (!challenges?.length) return null;

            const { data: rooms, error: roomError } = await client
                .from('pool_matches')
                .select('challenge_id, current_turn, status, pending_winner_seat')
                .in('challenge_id', challenges.map(challenge => String(challenge.id)))
                .in('status', ['active', 'ACTIVE', 'searching', 'SEARCHING', 'waiting', 'WAITING'])
                .is('player_b_id', null)
                .order('created_at', { ascending: true })
                .limit(25);
            if (roomError) throw roomError;

            const savedRooms = new Map((rooms || [])
                .filter(room => Number(room.current_turn) === 1
                    || (String(room.status).toLowerCase() === 'waiting' && room.pending_winner_seat != null))
                .map(room => [String(room.challenge_id), room]));
            const challenge = challenges.find(item => savedRooms.has(String(item.id)));
            return challenge ? { id: String(challenge.id), stake: Number(challenge.stake) } : null;
        }

        // Open this player's stake challenge and start the shared table at once.
        //
        // This is startStakeChallenge() without the matchmaking search: the
        // 5-10 second "Searching for Opponent" modal is a waiting screen by
        // another name, so the player is sent into the arena immediately.
        async function startPoolSoloRun() {
            const client = getSupabaseAuthClient();
            if (!client || !activeUser.id) {
                launchGameModule('free');
                return;
            }
            const stake = STAKE_PRESETS.includes(selectedStakeAmount) ? selectedStakeAmount : MIN_STAKE;
            const storageKey = `oddzone-pending-stake-open:${activeUser.id}`;
            const request = getOrCreateStakeOpenRequest(storageKey, POOL_MATCH_GAME, stake);
            const { data, error } = await runWithFreshSupabaseSession(client, () => client.rpc('open_duel_once', {
                p_game_id: POOL_MATCH_GAME,
                p_stake: stake,
                p_request_id: request.requestId
            }));
            if (error) throw error;
            const balance = Number(data?.balance);
            const serverPayout = Number(data?.payout);
            if (!data?.challenge_id || !Number.isFinite(balance) || !Number.isFinite(serverPayout)) {
                throw new Error('The server did not return a complete stake confirmation.');
            }

            localStorage.removeItem(storageKey);
            userWalletBalance = balance;
            updateWalletDisplay();

            selectedGameId = POOL_MATCH_GAME;
            selectedGameTitle = '8-Ball Pool';
            selectStakeAmount(stake);
            // `wasSolo` is what finishTimedMatch() reads to report the score as
            // banked rather than searching for a partner.
            activeStakeChallenge = {
                id: data.challenge_id,
                gameId: POOL_MATCH_GAME,
                gameTitle: '8-Ball Pool',
                stake,
                payout: serverPayout,
                status: 'playing',
                opponentId: data.opponent_id || null,
                creatorId: activeUser.id,
                wasSolo: true
            };
            closeMatchmakingModal();
            launchGameModule('stake');
        }

        // The 5-10 second window closed with nobody waiting: play solo.
        async function onDuelSearchExpired(search) {
            if (!search || search.resolved || activeDuelSearch !== search) return;
            search.resolved = true;
            activeDuelSearch = null;
            setSearchProgress(1);

            const challenge = activeStakeChallenge;
            if (!challenge || challenge.id !== search.challengeId) return;

            // finishTimedMatch() reads this so the post-game copy tells the
            // player their score is banked for a later match rather than
            // claiming someone is still searching for them.
            challenge.wasSolo = true;
            challenge.status = 'solo';

            setMatchmakingText('No Opponent Found', 'Dropping you into a solo run...');
            const subEl = document.getElementById('matchmaking-status-sub');
            if (subEl) subEl.textContent = 'Your score is saved and will be matched against a later opponent.';

            try {
                const client = getSupabaseAuthClient();
                const { data, error } = await client.rpc('begin_solo_play', { p_challenge_id: challenge.id });
                if (error) throw error;
                if (data?.paired) {
                    onDuelOpponentFound(data, challenge);
                    return;
                }
            } catch (e) {
                console.warn('begin_solo_play failed:', e);
                setMatchmakingText(
                    'Starting your solo run',
                    'The lobby could not update just now. Your score will still be submitted to the server at the end of the run.'
                );
            }

            const token = activeStakeChallenge;
            setTimeout(() => {
                // Same stale-timer guard as onDuelOpponentFound(): if the player
                // cancelled or started something else during these 800ms, this
                // must not close that screen.
                if (activeStakeChallenge !== token) return;
                closeMatchmakingModal();
                launchGameModule('stake');
            }, 800);
        }

        // A player who was ALREADY waiting (their row was 'queued' with a
        // banked score) gets paired by someone else arriving in the search
        // window. They never ran a search themselves, so beginDuelSearch() and
        // its timer are not involved -- but they still need to be told, and the
        // game they are in must not be torn down mid-run.
        function showOpponentFoundNotice(row) {
            const challenge = activeStakeChallenge;
            if (challenge) {
                challenge.opponentId = row.opponent_id || null;
                challenge.opponentName = row.opponent_name || 'Opponent';
            }
            // Surface it in the arena without interrupting play. The resul
            // card is reserved for a settled duel; this is just the pairing.
            if (typeof addInAppNotification === 'function') {
                addInAppNotification(
                    'Opponent found!',
                    (row.opponent_name || 'An opponent') + ' accepted your challenge. Play on - the winner is decided when you finish.',
                    'info'
                );
            }
        }

        // Look up an opponent's display name and avatar.
        //
        // public_profiles, NOT profiles. profiles has an owner-only read policy
        // for a reason -- it also holds wallet_balance, email and the KYC
        // fields, so a cross-player read of it would be a data leak.
        // public_profiles carries exactly username + avatar_url and is the one
        // table that is world-readable on purpose.
        async function fetchOpponentProfile(opponentId) {
            const fallback = { name: 'Opponent', avatar: '' };
            if (!opponentId) return fallback;
            const client = getSupabaseAuthClient();
            if (!client) return fallback;
            try {
                const { data, error } = await client
                    .from('public_profiles')
                    .select('username, avatar_url')
                    .eq('user_id', opponentId)
                    .maybeSingle();
                if (error || !data) return fallback;
                return {
                    name: data.username || fallback.name,
                    avatar: data.avatar_url || ''
                };
            } catch (e) {
                return fallback;
            }
        }

        // A duel I took part in has resolved. Show the result card.
        async function showSettledDuelResult(row) {
            if (!row?.id || settledDuelResultsShown.has(row.id)
                || settledDuelResultsInProgress.has(row.id)) return;
            settledDuelResultsInProgress.add(row.id);
            try {
                const opponentRow = row.opponent_id
                    ? await getSettledOpponentChallenge(row)
                    : null;
                if (row.opponent_id && !opponentRow && row.opponent_score == null) {
                    throw new Error('The opponent’s final score is not available yet. Reopen this challenge in a moment.');
                }
                const myScore = Number(row.score);
                const oppScore = Number(row.opponent_score ?? opponentRow?.score);
                if (!Number.isSafeInteger(myScore) || myScore < 0
                    || !Number.isSafeInteger(oppScore) || oppScore < 0) {
                    throw new Error('The final scores could not be verified.');
                }

                // The opponent snapshot is written at match time, so the card
                // still renders if the profile has since changed.
                let oppName = row.opponent_name;
                let oppAvatar = row.opponent_avatar || '';
                if (!oppName || !oppAvatar) {
                    const profile = await fetchOpponentProfile(row.opponent_id);
                    oppName = oppName || profile.name;
                    oppAvatar = oppAvatar || profile.avatar;
                }

                showMatchResultModal({
                    gameId: row.game_id,
                    stake: row.stake,
                    payout: row.payout,
                    myScore,
                    oppScore,
                    oppName,
                    oppAvatar,
                    winnerId: row.winner_id
                });
                settledDuelResultsShown.add(row.id);

                // The server moved the money, so the local balance is now a
                // guess. Refresh it after showing the authoritative result.
                await refreshWalletFromServer();
                renderActiveChallenges();
            } finally {
                settledDuelResultsInProgress.delete(row.id);
            }
        }

        // ── Realtime: QUEUED -> MATCHED -> PLAYING -> WON/LOST/TIE ───────────
        // Only one channel is ever opened. It is held in duelChannel rather
        // than re-subscribed, so a second call cannot stack duplicate listeners
        // that each render their own result card.
        function subscribeDuelRealtime() {
            const client = getSupabaseAuthClient();
            if (!client || typeof client.channel !== 'function') return;
            if (duelChannel) return;

            duelChannel = client
                .channel('oddzone:duel')
                .on(
                    'postgres_changes',
                    { event: '*', schema: 'public', table: 'stake_challenges' },
                    payload => handleDuelRowUpdate(payload.new || {})
                )
                .subscribe(status => {
                    if (status === 'SUBSCRIBED') console.log('duel realtime: subscribed');
                    if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                        console.warn('duel realtime:', status);
                    }
                });
        }

        async function handleDuelRowUpdate(row) {
            if (!row || !activeUser || !activeUser.id) return;
            const me = activeUser.id;
            const isMine = row.user_id === me;
            if (isMine || row.opponent_id === me) {
                void refreshUnplayedDuelReminder().catch(error => {
                    console.warn('Could not refresh unplayed challenge reminders:', error);
                });
            }
            if (!isMine && row.opponent_id !== me) {
                if (['queued', 'cancelled'].includes(row.status)
                    && typeof loadPendingBets === 'function') {
                    loadPendingBets();
                }
                return;
            }

            if (isMine && row.opponent_id && !row.settled_at
                && typeof addInAppNotification === 'function') {
                addInAppNotification(
                    'Your challenge was accepted',
                    'Your opponent accepted your challenge. Open the challenge and play your match.',
                    'info',
                    `duel-accepted-${row.id}`,
                    `duel_accepted:${row.id}`,
                    row.id
                );
            }
            if (!isMine && row.opponent_id === me && row.score_submitted_at
                && !row.settled_at && typeof addInAppNotification === 'function') {
                addInAppNotification(
                    'Your opponent has played',
                    'Your opponent submitted a score. Play within 5 hours or you will forfeit the challenge.',
                    'warning',
                    `duel-opponent-played-${row.id}`,
                    `opponent_played:${row.id}`
                );
            }

            // I was searching and my row has just been PAIRED.
            //
            // The signal is opponent_id being set, NOT status. Pairing
            // deliberately leaves both rows on 'queued' -- settle_duel() opens
            // with "if status='matched' then raise 'already settled'", so
            // flipping the status here would close the payout path before
            // either player had finished their game.
            if (isMine && row.opponent_id && activeDuelSearch && !activeDuelSearch.resolved) {
                onDuelOpponentFound({
                    opponent_id: row.opponent_id,
                    opponent_name: row.opponent_name,
                    opponent_avatar: row.opponent_avatar
                }, activeStakeChallenge);
                return;
            }

            // The player who was ALREADY waiting gets paired by someone else
            // arriving. They were not searching, so activeDuelSearch is null
            // and the branch above cannot fire -- but they still need to know.
            if (!isMine && row.opponent_id === me
                && row.status !== 'matched' && row.status !== 'cancelled'
                && typeof showOpponentFoundNotice === 'function') {
                const opponentProfile = await fetchOpponentProfile(row.user_id);
                const pairedChallenge = {
                    ...row,
                    opponent_id: row.user_id,
                    opponent_name: opponentProfile.name,
                    opponent_avatar: opponentProfile.avatar
                };
                const pending = activeStakeChallenge;
                if (activeDuelSearch && pending
                    && pending.gameId === row.game_id
                    && Number(pending.stake) === Number(row.stake)) {
                    onDuelOpponentFound(pairedChallenge, pending);
                } else {
                    showOpponentFoundNotice(pairedChallenge);
                }
                return;
            }

            if (row.status === 'matched') {
                // The opponent finished while I was waiting on a deferred (solo)
                // duel, so this push resolves it.
                //
                // The test is same game + same stake + they are my opponent --
                // NOT "is this row my challenge". The two rows always have
                // DIFFERENT ids (each player owns one), so comparing my
                // challenge id against row.user_id could never be true and the
                // deferred duel silently never resolved.
                const pending = activeStakeChallenge;
                const isMyOpponent = row.opponent_id === me;
                if (isMine && row.settled_at) {
                    if (pending?.id === row.id) activeStakeChallenge = null;
                    try {
                        await showSettledDuelResult(row);
                    } catch (error) {
                        console.warn('Could not show the settled duel result yet:', error);
                        addInAppNotification(
                            'Match settled',
                            error?.message || 'Your result is settled. Reopen the challenge to load the full scorecard.',
                            'warning',
                            `duel-result-error-${row.id}`,
                            `duel_result_error:${row.id}`,
                            row.id
                        );
                    }
                    renderActiveChallenges();
                    return;
                }
                if (pending && !isMine && isMyOpponent
                    && pending.gameId === row.game_id
                    && Number(pending.stake) === Number(row.stake)) {
                    const myRow = await getMyChallengeRow(pending.id);
                    if (!myRow) {
                        console.warn('Could not load my settled challenge row:', pending.id);
                        return;
                    }
                    activeStakeChallenge = null;
                    await showSettledDuelResult(myRow);
                    return;
                }
                await refreshWalletFromServer();
                renderActiveChallenges();
                return;
            }

            // Board updates for everyone else (a new queued challenge arrives).
            if (typeof loadPendingBets === 'function') loadPendingBets();
            renderActiveChallenges();
        }

        // Re-read my own challenge row so the result card shows the authoritative
        // score and payout rather than whatever the local object remembers.
        async function getMyChallengeRow(challengeId) {
            const client = getSupabaseAuthClient();
            if (!client || !challengeId) return null;
            try {
                const { data, error } = await client
                    .from('stake_challenges')
                    .select('*')
                    .eq('id', challengeId)
                    .maybeSingle();
                if (error) return null;
                return data || null;
            } catch (e) {
                return null;
            }
        }

        async function getSettledOpponentChallenge(challenge) {
            const client = getSupabaseAuthClient();
            if (!client || !challenge?.opponent_id || !challenge?.user_id || !challenge?.settled_at) {
                return null;
            }

            const { data, error } = await client
                .from('stake_challenges')
                .select('id, user_id, opponent_id, game_id, stake, score, status, settled_at')
                .eq('user_id', challenge.opponent_id)
                .eq('opponent_id', challenge.user_id)
                .eq('game_id', challenge.game_id)
                .eq('stake', challenge.stake)
                .eq('status', 'matched')
                .eq('settled_at', challenge.settled_at)
                .order('created_at', { ascending: false })
                .order('id', { ascending: false })
                .limit(1)
                .maybeSingle();
            if (error) throw error;
            return data || null;
        }

        function openAllChallenges() {
            const modal = document.getElementById('all-challenges-modal');
            if (!modal) return;
            setActiveChallengeStatus('');
            modal.classList.remove('hidden');
            modal.classList.add('flex');
            renderActiveChallenges('all-active-challenges', true);
        }

        function setActiveChallengeStatus(message) {
            const status = document.getElementById('all-challenges-status');
            if (!status) return;
            status.textContent = message;
            status.classList.toggle('hidden', !message);
        }

        function showActiveChallengeError(message) {
            openAllChallenges();
            setActiveChallengeStatus(message);
        }

        function closeAllChallenges() {
            const modal = document.getElementById('all-challenges-modal');
            if (!modal) return;
            modal.classList.add('hidden');
            modal.classList.remove('flex');
        }

        function createMatchFromAllChallenges() {
            closeAllChallenges();
            openGameOptions('8ball');
        }

        function renderActiveChallenges(containerId = 'home-active-challenges', showAll = false) {
            const container = document.getElementById(containerId);
            if (!container) return;
            // Will be populated from Supabase or local state
            const client = getSupabaseAuthClient();
            if (!client || !activeUser.id) {
                container.innerHTML = '<p class="text-xs text-slate-500">Log in to see your active 1v1 challenges.</p>';
                return;
            }
            const activeStatuses = ['playing', 'queued', 'solo'];
            const visibleStatuses = showAll
                ? activeStatuses
                : [...activeStatuses, 'matched', 'completed'];
            client.from('stake_challenges')
                .select('*')
                .eq('user_id', activeUser.id)
                .in('status', visibleStatuses)
                .order('created_at', { ascending: false })
                .limit(showAll ? 1000 : 5)
                .then(async ({ data, error }) => {
                    if (error) throw error;
                    if (!data || !data.length) {
                        container.innerHTML = showAll
                            ? '<p class="text-xs text-slate-500">No pending or active challenges. Create a match to get started.</p>'
                            : '<p class="text-xs text-slate-500">No active challenges. Pick a game and stake to start.</p>';
                        return;
                    }
                    const poolChallenges = data.filter(ch => ch.game_id === '8ball'
                        && !['matched', 'completed'].includes(String(ch.status || '').toLowerCase()));
                    const poolIds = poolChallenges.map(ch => String(ch.id));
                    const poolByChallenge = new Map();
                    if (poolIds.length) {
                        const [hostRows, guestRows] = await Promise.all([
                            client.from('pool_matches')
                                .select('challenge_id,player_a_id,player_b_id,player_a_challenge_id,player_b_challenge_id,current_turn,status,pending_winner_seat')
                                .in('player_a_challenge_id', poolIds),
                            client.from('pool_matches')
                                .select('challenge_id,player_a_id,player_b_id,player_a_challenge_id,player_b_challenge_id,current_turn,status,pending_winner_seat')
                                .in('player_b_challenge_id', poolIds)
                        ]);
                        if (hostRows.error) throw hostRows.error;
                        if (guestRows.error) throw guestRows.error;
                        [...(hostRows.data || []), ...(guestRows.data || [])]
                            .forEach(row => {
                                if (row.player_a_challenge_id) poolByChallenge.set(String(row.player_a_challenge_id), row);
                                if (row.player_b_challenge_id) poolByChallenge.set(String(row.player_b_challenge_id), row);
                            });
                    }
                    const opponentIds = [...new Set(poolChallenges.map(ch => {
                        const row = poolByChallenge.get(String(ch.id));
                        if (!row?.player_b_id) return null;
                        return String(row.player_a_challenge_id) === String(ch.id) ? row.player_b_id : row.player_a_id;
                    }).filter(Boolean).map(String))];
                    const opponentNames = new Map();
                    if (opponentIds.length) {
                        const { data: profiles, error: profileError } = await client
                            .from('public_profiles')
                            .select('user_id,username')
                            .in('user_id', opponentIds);
                        if (profileError) throw profileError;
                        (profiles || []).forEach(profile => opponentNames.set(String(profile.user_id), profile.username || 'Opponent'));
                    }
                    container.innerHTML = data.map(ch => {
                        let displayStatus = ch.status.toUpperCase();
                        let statusColor = 'text-slate-400';
                        const poolMatch = ch.game_id === '8ball' ? poolByChallenge.get(String(ch.id)) : null;
                        const poolSeat = poolMatch
                            ? (String(poolMatch.player_a_challenge_id) === String(ch.id) ? 0 : 1)
                            : -1;
                        const poolOpponentId = poolMatch
                            ? (poolSeat === 0 ? poolMatch.player_b_id : poolMatch.player_a_id)
                            : null;
                        const poolOpponentName = poolOpponentId
                            ? (opponentNames.get(String(poolOpponentId)) || 'Opponent')
                            : null;
                        if (poolMatch && String(poolMatch.status).toLowerCase() !== 'completed') {
                            if (poolMatch.pending_winner_seat != null) {
                                displayStatus = 'RESULT WAITING';
                                statusColor = 'text-amber-300';
                            } else if (!poolMatch.player_b_id) {
                                displayStatus = 'Searching for Opponent';
                                statusColor = 'text-amber-300';
                            } else if (Number(poolMatch.current_turn) === poolSeat) {
                                displayStatus = 'Your Turn!';
                                statusColor = 'text-emerald-300 animate-pulse';
                            } else {
                                displayStatus = `Waiting for ${poolOpponentName || 'Opponent'}`;
                                statusColor = 'text-cyan-300';
                            }
                        } else if (ch.status === 'queued') {
                            displayStatus = 'SEARCHING';
                            statusColor = 'text-amber-300';
                        } else if (ch.status === 'solo') {
                            // A solo row is a challenge waiting to be taken on:
                            // the owner already has a score banked.
                            displayStatus = ch.score_submitted_at ? 'SCORE BANKED' : 'SOLO RUN';
                            statusColor = ch.score_submitted_at ? 'text-emerald-300' : 'text-cyan-300';
                        } else if (ch.status === 'playing') {
                            statusColor = 'text-cyan-400';
                        } else if (ch.status === 'matched' || ch.status === 'completed') {
                            if (ch.winner_id === activeUser.id) {
                                displayStatus = 'WON';
                                statusColor = 'text-accentGreen';
                            } else if (ch.winner_id && ch.winner_id !== activeUser.id) {
                                displayStatus = 'LOST';
                                statusColor = 'text-rose-500';
                            } else {
                                displayStatus = 'TIE';
                                statusColor = 'text-slate-300';
                            }
                        }

                        const gameTitle = GAME_CATALOG.find(g => g.id === ch.game_id)?.title || ch.game_id;
                        // Opening a challenge must work on the FIRST tap.
                        //
                        // The row used to be an inline onclick that carried the
                        // whole challenge as base64, which is both double-quote
                        // hostile and can be swallowed by the 300ms tap delay a
                        // mobile browser applies to a newly-rendered element.
                        // The row is now a real button: the challenge id is
                        // stored in a data attribute and resolved by a delegated
                        // listener, so no tap is lost and no encoding can break
                        // the handler.
                        const isPoolRow = !!poolMatch && ch.game_id === '8ball';

                        return `<button type="button" data-challenge-id="${String(ch.id)}" data-pool-row="${isPoolRow ? '1' : '0'}" class="w-full text-left flex items-center justify-between gap-3 rounded-xl border ${displayStatus === 'Your Turn!' ? 'border-emerald-300/40 bg-emerald-400/10' : 'border-white/10 bg-cardBg'} px-4 py-3 cursor-pointer hover:bg-white/5 transition touch-manipulation" style="touch-action:manipulation;-webkit-tap-highlight-color:transparent">
                            <div class="min-w-0"><p class="truncate text-xs font-bold">${gameTitle}</p><p class="mt-0.5 text-[10px] text-slate-400">₦${Number(ch.stake).toLocaleString()} stake</p></div>
                            <span class="shrink-0 text-[10px] font-bold ${statusColor}">${displayStatus}</span>
                        </button>`;
                    }).join('');
                })
                .catch(error => {
                    console.error('Could not render active pool matches:', error);
                    container.innerHTML = '<p class="text-xs text-rose-300">Could not load active matches. Check your connection and try again.</p>';
                });
        }

        // One delegated listener for every challenge row, installed once.
        //
        // Rows are re-rendered constantly (realtime, poll, tab switch), so a
        // per-row listener would be rebound dozens of times; a delegated
        // handler on the document survives every re-render. `pointerdown` is
        // what opens the challenge, not `click`: on mobile a click can be
        // dropped by the 300ms delay or suppressed by the previous scroll, and
        // that is exactly the "tap does nothing until you press X" symptom.
        // A short guard keeps pointerdown + click from opening it twice.
        let lastChallengeOpenAt = 0;
        function openChallengeRow(target) {
            const row = target?.closest?.('[data-challenge-id]');
            if (!row) return false;
            const id = row.getAttribute('data-challenge-id');
            if (!id) return false;
            const now = Date.now();
            if (now - lastChallengeOpenAt < 700) return true;
            lastChallengeOpenAt = now;
            setActiveChallengeStatus('Opening challenge…');
            // Keep the list available while the fresh challenge row loads.
            // Closing it only after a successful read ensures errors are visible
            // and do not look like a tap that did nothing.
            closeGameOptions();
            if (row.getAttribute('data-pool-row') === '1') {
                // A pool row is a live table: resolve it against a fresh turn
                // row rather than replaying the snapshot the card was built
                // from (which may already be one turn out of date).
                selectedGameId = POOL_MATCH_GAME;
                selectedGameTitle = '8-Ball Pool';
                poolStatusChallengeId = String(id);
                void checkPoolStatusNow(id).catch(error => {
                    console.error('Could not open the 8-Ball challenge:', error);
                    showActiveChallengeError(error?.message || 'Could not open this 8-Ball challenge.');
                });
                return true;
            }
            void openChallengeById(id);
            return true;
        }

        // Read the challenge fresh and hand it to showMatchResultFromStr(), so
        // opening never depends on the snapshot embedded when the list rendered.
        async function openChallengeById(challengeId) {
            const client = getSupabaseAuthClient();
            if (!client || !activeUser?.id) {
                setStakeErr('Sign in to open this challenge.');
                return;
            }
            try {
                const { data, error } = await client
                    .from('stake_challenges')
                    .select('*')
                    .eq('id', String(challengeId))
                    .eq('user_id', activeUser.id)
                    .maybeSingle()
                    .setHeader('Cache-Control', 'no-cache');
                if (error) throw error;
                if (!data) throw new Error('This challenge is no longer available.');
                // The row started this: whatever it opens must not be buried
                // under the list it came from.
                closeAllChallenges();
                if (data.game_id === '8ball') {
                    selectedGameId = POOL_MATCH_GAME;
                    selectedGameTitle = '8-Ball Pool';
                    await checkPoolStatusNow(String(challengeId));
                    return;
                }
                await showMatchResultFromStr(btoa(encodeURIComponent(JSON.stringify(data))));
            } catch (error) {
                console.error('Could not open the challenge:', error);
                showActiveChallengeError(error?.message || 'Could not open this challenge.');
            }
        }

        // Installed once: capture phase, so nothing inside the row can stop it.
        function installChallengeRowHandler() {
            if (window.__oddzoneChallengeRowsBound) return;
            window.__oddzoneChallengeRowsBound = true;
            const onActivate = event => {
                // Only a deliberate press on a ROW counts. Touching outside the
                // list (the backdrop, the X) must leave it alone.
                const row = event.target?.closest?.('[data-challenge-id]');
                if (!row) return;
                if (event.type === 'pointerdown' && event.button != null && event.button > 0) return;
                // Not preventDefault(): cancelling pointerdown also cancels the
                // click event on some mobile browsers, which is the tap we are
                // trying to guarantee. openChallengeRow() de-duplicates instead.
                openChallengeRow(row);
            };
            document.addEventListener('pointerdown', onActivate, { capture: true, passive: true });
            document.addEventListener('click', onActivate, { capture: true });
            document.addEventListener('keydown', event => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                if (!event.target?.closest?.('[data-challenge-id]')) return;
                event.preventDefault();
                openChallengeRow(event.target);
            }, { capture: true });
        }
        installChallengeRowHandler();

        async function showMatchResultFromStr(encoded) {
            try {
                const ch = JSON.parse(decodeURIComponent(atob(encoded)));

                // Only show detailed result modal for resolved matches
                if (ch.status !== 'matched' && ch.status !== 'completed') {
                    activeStakeChallenge = ch;
                    selectedGameId = ch.game_id;
                    selectedStakeAmount = Number(ch.stake);
                    const game = GAME_CATALOG.find(candidate => candidate.id === ch.game_id);
                    selectedGameTitle = game?.title || ch.game_id;
                    const modal = document.getElementById('matchmaking-modal');
                    if (modal) modal.classList.remove('hidden');

                    if (ch.score_submitted_at) {
                        // REMOTE ASYNC: my run is submitted and the rival plays on
                        // their OWN device. There is nothing to watch and nothing
                        // to be prompted about -- this is a result, not a turn, and
                        // in particular not a request for either player to shoot
                        // "next". The modal is dismissible either way so nobody is
                        // held on a screen waiting for somebody else's move.
                        document.getElementById('matchmaking-status-title').textContent = 'Run Submitted';
                        document.getElementById('matchmaking-status-sub').textContent =
                            `Your ${Number(ch.score || 0).toLocaleString()} pts are locked in at ₦${Number(ch.stake).toLocaleString()}. The winner is decided on the server once both players have played.`;
                        document.getElementById('match-score-you').textContent = Number(ch.score || 0).toLocaleString();
                        document.getElementById('matchmaking-score-breakdown').classList.remove('hidden');
                        document.getElementById('matchmaking-cancel-btn').classList.remove('hidden');
                        document.getElementById('matchmaking-home-btn')?.classList.remove('hidden');
                        return;
                    }

                    if (ch.opponent_id) {
                        onDuelOpponentFound({
                            opponent_id: ch.opponent_id,
                            opponent_name: ch.opponent_name,
                            opponent_avatar: ch.opponent_avatar
                        }, ch);
                    } else if (ch.status === 'solo') {
                        ch.wasSolo = true;
                        closeMatchmakingModal();
                        launchGameModule('stake');
                    } else {
                        beginDuelSearch(ch);
                    }
                    return;
                }

                // It's a resolved match. Fetch opponent profile if possible
                // Snapshots taken at match time, so the card renders a name and
                // avatar even if the profile has since been edited.
                let oppName = ch.opponent_name || 'Opponent';
                let oppAvatar = ch.opponent_avatar || '';
                let oppScore = null;
                const client = getSupabaseAuthClient();
                if (ch.opponent_id) {
                    const opponentRow = await getSettledOpponentChallenge(ch);
                    oppScore = ch.opponent_score ?? opponentRow?.score;
                    if (oppScore == null) {
                        throw new Error('The opponent’s final score is not available yet. Reopen this challenge in a moment.');
                    }
                } else {
                    oppScore = ch.opponent_score ?? 0;
                }
                const myScore = Number(ch.score) || 0;
                oppScore = Number(oppScore);
                if (!Number.isSafeInteger(myScore) || myScore < 0) {
                    throw new Error('Your final score could not be verified.');
                }
                if (!Number.isSafeInteger(oppScore) || oppScore < 0) {
                    throw new Error('The opponent’s final score could not be verified.');
                }

                if (client && ch.opponent_id && (oppName === 'Opponent' || !oppAvatar)) {
                    // The profiles table has a 'username' column, not 'name'.
                    // Selecting a column that does not exist makes PostgREST
                    // reject the whole query with a 400, so this used to always
                    // return null and the card fell back to the literal string
                    // "Opponent".
                    const profile = await fetchOpponentProfile(ch.opponent_id);
                    oppName = oppName === 'Opponent' ? profile.name : oppName;
                    oppAvatar = oppAvatar || profile.avatar;
                }

                showMatchResultModal({
                    gameId: ch.game_id,
                    stake: ch.stake,
                    payout: ch.payout || Math.floor(ch.stake * 1.8),
                    myScore: myScore,
                    oppScore: oppScore,
                    oppName: oppName,
                    oppAvatar: oppAvatar,
                    winnerId: ch.winner_id
                });
            } catch (e) {
                console.error("Error opening match result:", e);
            }
        }

        function showMatchResultModal(data) {
            const modal = document.getElementById('match-result-modal');
            if (!modal) return;

            const isWin = data.winnerId === activeUser.id;
            const isTie = !data.winnerId;
            const isLoss = !isWin && !isTie;

            // `payout` reaches this card from three places (the settle_duel
            // response, a re-read challenge row, and a realtime payload) and
            // the column defaults to 0. Formatting that straight into the
            // template produced "+₦NaN" for a missing value and "+₦0" for a
            // genuine win, so fall back to the same 1.8x figure the challenge
            // board uses when there is no usable payout on the row.
            const stakeAmount = Number(data.stake) || 0;
            const payoutRaw = Number(data.payout);
            const payoutAmount = (Number.isFinite(payoutRaw) && payoutRaw > 0)
                ? payoutRaw
                : Math.floor(stakeAmount * 1.8);

            const headerBg = document.getElementById('mr-header-bg');
            const outcomeIcon = document.getElementById('mr-outcome-icon');
            const outcomeTitle = document.getElementById('mr-outcome-title');
            const outcomeAmount = document.getElementById('mr-outcome-amount');

            // Set styles based on outcome
            if (isWin) {
                headerBg.className = 'pt-8 pb-10 px-6 text-center relative overflow-hidden bg-gradient-to-br from-emerald-900 to-emerald-950';
                outcomeIcon.className = 'w-20 h-20 mx-auto rounded-full bg-emerald-500/20 border-4 border-emerald-500 flex items-center justify-center mb-4 shadow-xl shadow-emerald-500/20 z-10 relative';
                outcomeIcon.innerHTML = '<i class="fa-solid fa-trophy text-3xl text-emerald-400"></i>';
                outcomeTitle.textContent = 'Victory';
                outcomeTitle.className = 'text-2xl font-black text-white uppercase tracking-wider relative z-10';
                outcomeAmount.textContent = `+₦${payoutAmount.toLocaleString()}`;
                outcomeAmount.className = 'text-lg font-bold text-emerald-400 mt-1 relative z-10';
            } else if (isLoss) {
                headerBg.className = 'pt-8 pb-10 px-6 text-center relative overflow-hidden bg-gradient-to-br from-rose-900 to-rose-950';
                outcomeIcon.className = 'w-20 h-20 mx-auto rounded-full bg-rose-500/20 border-4 border-rose-500 flex items-center justify-center mb-4 shadow-xl shadow-rose-500/20 z-10 relative';
                outcomeIcon.innerHTML = '<i class="fa-solid fa-skull text-3xl text-rose-400"></i>';
                outcomeTitle.textContent = 'Defeat';
                outcomeTitle.className = 'text-2xl font-black text-white uppercase tracking-wider relative z-10';
                outcomeAmount.textContent = `-₦${Number(data.stake).toLocaleString()}`;
                outcomeAmount.className = 'text-lg font-bold text-rose-400 mt-1 relative z-10';
            } else {
                headerBg.className = 'pt-8 pb-10 px-6 text-center relative overflow-hidden bg-gradient-to-br from-slate-800 to-slate-900';
                outcomeIcon.className = 'w-20 h-20 mx-auto rounded-full bg-slate-500/20 border-4 border-slate-600 flex items-center justify-center mb-4 shadow-xl z-10 relative';
                outcomeIcon.innerHTML = '<i class="fa-solid fa-handshake text-3xl text-slate-400"></i>';
                outcomeTitle.textContent = 'Draw';
                outcomeTitle.className = 'text-2xl font-black text-white uppercase tracking-wider relative z-10';
                outcomeAmount.textContent = `Refunded`;
                outcomeAmount.className = 'text-lg font-bold text-slate-400 mt-1 relative z-10';
            }

            // Set scores & players
            document.getElementById('mr-user-score').textContent = Number(data.myScore).toLocaleString();
            document.getElementById('mr-opp-score').textContent = Number(data.oppScore).toLocaleString();

            const myAvatar = getProfilePhoto();
            const userAvatarEl = document.getElementById('mr-user-avatar');
            if (myAvatar) {
                userAvatarEl.style.backgroundImage = `url('${myAvatar}')`;
                userAvatarEl.innerHTML = '';
            } else {
                userAvatarEl.style.backgroundImage = 'none';
                userAvatarEl.innerHTML = `<div class="w-full h-full flex items-center justify-center bg-slate-800 text-slate-500"><i class="fa-solid fa-user"></i></div>`;
            }

            const oppAvatarEl = document.getElementById('mr-opp-avatar');
            document.getElementById('mr-opp-name').textContent = data.oppName;
            if (data.oppAvatar) {
                oppAvatarEl.style.backgroundImage = `url('${data.oppAvatar}')`;
                oppAvatarEl.innerHTML = '';
            } else {
                oppAvatarEl.style.backgroundImage = 'none';
                oppAvatarEl.innerHTML = `<div class="w-full h-full flex items-center justify-center bg-slate-800 text-slate-500"><i class="fa-solid fa-user"></i></div>`;
            }

            // Set game info
            const gameTitle = GAME_CATALOG.find(g => g.id === data.gameId)?.title || data.gameId;
            document.getElementById('mr-game-title').textContent = gameTitle;
            document.getElementById('mr-rematch-amount').textContent = Number(data.stake).toLocaleString();

            // Set up rematch button
            const rematchBtn = document.getElementById('mr-rematch-btn');
            rematchBtn.className = 'w-full py-3.5 rounded-xl text-[#1a0e00] font-black text-xs uppercase tracking-wider transition hover:brightness-110 flex items-center justify-center gap-2 shadow-lg mb-3 ' +
                (isWin ? 'bg-gradient-to-r from-emerald-400 to-teal-500 shadow-emerald-500/20' :
                 isLoss ? 'bg-gradient-to-r from-amber-400 to-orange-500 shadow-orange-500/20' :
                 'bg-gradient-to-r from-cyan-400 to-blue-500 shadow-cyan-500/20');

            rematchBtn.onclick = () => {
                closeMatchResultModal();
                selectedGameId = data.gameId;
                selectedGameTitle = gameTitle;
                selectedGameUrl = GAME_CATALOG.find(g => g.id === data.gameId)?.url || GAME_CATALOG.find(g => g.id === data.gameId)?.path;
                selectedStakeAmount = data.stake;
                startStakeChallenge();
            };

            modal.classList.remove('hidden');
        }

        function closeMatchResultModal() {
            const modal = document.getElementById('match-result-modal');
            if (modal) modal.classList.add('hidden');
        }

        function closeMatchmakingModal() {
            const modal = document.getElementById('matchmaking-modal');
            if (!modal) return;
            modal.classList.add('hidden');
            // Left populated, these would leak the last opponent's avatar and a
            // stale progress bar into the next duel, which opens on the same
            // screen.
            showSearchBar(false);
            setSearchProgress(0);
            hideOpponentCard();
            stopDuelSearch();
        }

        function closeMatchmakingAndGoGames() {

            closeMatchmakingModal();
            switchTab('games');
        }

        async function cancelActiveChallenge() {
            if (!activeStakeChallenge) { closeMatchmakingModal(); return; }
            const { id, status } = activeStakeChallenge;
            if (status === 'matched') {
                const titleEl = document.getElementById('matchmaking-status-title');
                const subEl = document.getElementById('matchmaking-status-sub');
                if (titleEl) titleEl.textContent = 'Match already settled';
                if (subEl) subEl.textContent = 'This challenge has been matched and cannot be cancelled.';
                return;
            }

            const client = getSupabaseAuthClient();
            if (!client || !activeUser.id) {
                const subEl = document.getElementById('matchmaking-status-sub');
                if (subEl) subEl.textContent = 'The server is unavailable. Your challenge is unchanged; reconnect before cancelling.';
                return;
            }

            try {
                const { data, error } = await client.rpc('cancel_duel', { p_challenge_id: id });
                if (error) throw error;
                if (data?.cancelled !== true || !Number.isFinite(Number(data.refunded))) {
                    throw new Error('The server did not confirm the challenge refund.');
                }
            } catch (e) {
                console.warn('cancel_duel failed:', e);
                const titleEl = document.getElementById('matchmaking-status-title');
                const subEl = document.getElementById('matchmaking-status-sub');
                if (titleEl) titleEl.textContent = 'Challenge not cancelled';
                if (subEl) subEl.textContent = e?.message || 'Could not cancel on the server. Your wallet was not changed.';
                return;
            }

            await refreshWalletFromServer();
            activeStakeChallenge = null;
            closeMatchmakingModal();
            renderActiveChallenges();
            renderProfileRecentActivity();
        }

        async function loadProfileFollowCounts() {
            const followersNode = document.getElementById('profile-followers-count');
            const followingNode = document.getElementById('profile-following-count');
            if (!followersNode || !followingNode) return;
            if (!activeUser?.id || activeUser.isGuest) {
                followersNode.textContent = '0';
                followingNode.textContent = '0';
                return;
            }

            followersNode.textContent = '…';
            followingNode.textContent = '…';
            const client = getSupabaseAuthClient();
            if (!client) {
                followersNode.textContent = '—';
                followingNode.textContent = '—';
                return;
            }

            try {
                const [followers, following] = await Promise.all([
                    client.from('user_follows')
                        .select('follower_id', { count: 'exact', head: true })
                        .eq('followed_id', activeUser.id),
                    client.from('user_follows')
                        .select('followed_id', { count: 'exact', head: true })
                        .eq('follower_id', activeUser.id)
                ]);
                if (followers.error) throw followers.error;
                if (following.error) throw following.error;
                followersNode.textContent = String(followers.count ?? 0);
                followingNode.textContent = String(following.count ?? 0);
            } catch (error) {
                console.error('Could not load real follower counts:', error);
                followersNode.textContent = '—';
                followingNode.textContent = '—';
            }
        }



        function launchGame(title, url, mode) {
            if (!url) {
                alert('This game is not available yet.');
                return;
            }

            document.getElementById('oddzone-game-frame').classList.add('hidden');
            document.getElementById('game-iframe').classList.remove('hidden');
            document.getElementById('game-scoreboard').classList.add('hidden');
            document.getElementById('arena-game-title').innerText = title;
            document.getElementById('arena-mode-badge').innerText = mode === 'free' ? 'Free Play' : '1v1 Match';
            document.getElementById('game-iframe').src = url;
            document.getElementById('game-arena-modal').classList.remove('hidden');
        }

        let pendingLaunchInfo = null;
        // The mode the current arena run was launched in. "Play Again" reuses
        // it so a free run stays free and a practice run stays practice.
        let pendingLaunchMode = 'free';

        function startArenaMatchNow() {
            const overlay = document.getElementById('arena-tap-to-start-overlay');
            if (overlay) overlay.classList.add('hidden');
            if (!pendingLaunchInfo) return;
            const { mode, gameId } = pendingLaunchInfo;
            const isTimedMode = mode === 'practice' || mode === 'stake' || mode === 'free';
            // Never start a second clock for the same run: the caller usually
            // started it already, and a duplicate would reset the score/deadline.
            if (isTimedMode && !(activeTimedMatch && !activeTimedMatch.completed && activeTimedMatch.gameId === gameId)) {
                startTimedMatch(mode, null, gameId);
            }
            try {
                const frame = document.getElementById('oddzone-game-frame');
                if (frame && frame.contentWindow) {
                    frame.contentWindow.__oddzoneStart?.();
                    frame.contentWindow.postMessage({ type: 'oddzone:start' }, '*');
                }
                const extFrame = document.getElementById('game-iframe');
                if (extFrame && extFrame.contentWindow) {
                    extFrame.contentWindow.postMessage({ type: 'oddzone:start' }, '*');
                }
            } catch(e) {}
            pendingLaunchInfo = null;
        }

        function openGameOptions(gameId) {
            const game = GAME_CATALOG.find(candidate => candidate.id === gameId);
            if (!game) return;
            selectedGameId = game.id;
            selectedGameTitle = game.title;
            selectedGameUrl = game.url || game.path;
            document.getElementById('game-options-title').innerText = game.title;
            // Reset stake UI to defaul
            selectedStakeAmount = 1000;
            selectStakeAmount(1000);
            const errEl = document.getElementById('stake-error-status');
            if (errEl) errEl.textContent = '';
            document.getElementById('stake-challenge-option')?.classList.toggle('hidden', game.supportsStake === false);
            renderGameLeaderboard(game.id);
            document.getElementById('game-options-modal').classList.remove('hidden');
        }

        function closeGameOptions() {
            document.getElementById('game-options-modal').classList.add('hidden');
        }

        function playSelectedGame() {
            closeGameOptions();
            // 8-Ball Pool: opening the game is also a matchmaking request.
            if (selectedGameId === '8ball') { void openPoolMatchmaking(); return; }
            launchGameModule('free');
        }

        function playOddZoneScorePractice() {
            closeGameOptions();
            launchGameModule('practice');
        }

        // The directory that index.html itself is served from, always with a
        // trailing slash.
        //
        // This repo is published as a PROJECT PAGE a
        // https://<user>.github.io/OddZone-Bet/, so the site root is
        // /OddZone-Bet/ and NOT /. A root-relative "/games/..." therefore
        // resolves against the host root, escapes the project directory, and
        // GitHub Pages answers with its 404 page. Deriving the base from the
        // document's own location is what keeps the games working whether the
        // app is hosted at the root, under a project sub-path, or opened
        // straight off disk.
        function getAppBasePath() {
            const path = window.location.pathname || '/';
            const lastSlash = path.lastIndexOf('/');
            // For "/OddZone-Bet/index.html" the base is "/OddZone-Bet/".
            // For "/" the base is "/" (already correct, no change needed).
            const base = lastSlash === -1 ? '/' : path.slice(0, lastSlash + 1);
            if (base.endsWith('/')) return base;
            // GitHub Pages also serves ".../OddZone-Bet" (no trailing slash).
            return base + '/';
        }

        // The directory names that make up the repo root, as they exist on disk.
        // GitHub Pages matches paths case-sensitively, so a catalog entry like
        // "games/standalone/8-Ball-Pool.html" would 404 even though the file is
        // right there as "8-ball-pool.html". Catalog paths are corrected against
        // this list before they are requested.
        const GAME_PATH_SEGMENT_CASE = {
            games: 'games',
            standalone: 'standalone',
            previews: 'previews',
            hextris: 'hextris',
            'cave-runner': 'cave-runner',
            dist: 'dist',
            block_blast: 'block_blast'
        };
        const GAME_FILE_NAME_CASE = {
            '8-ball-pool.html': '8-ball-pool.html',
            'breakout.html': 'breakout.html',
            'classic-snake.html': 'classic-snake.html',
            'memory-match.html': 'memory-match.html',
            'piano-tiles.html': 'piano-tiles.html',
            'pipe-hopper.html': 'pipe-hopper.html',
            'rail-runner-3d.html': 'rail-runner-3d.html',
            'oddzone.html': 'oddzone.html',
            'index.html': 'index.html'
        };

        // Rewrites a repo-relative game path to the exact on-disk casing.
        function canonicalGamePath(pathOrUrl) {
            const raw = String(pathOrUrl || '').trim();
            if (!raw) return '';
            if (/^(https?:|data:|blob:)/i.test(raw) || raw.startsWith('//')) return raw;

            const [pathPart, ...rest] = raw.split('?');
            const suffix = rest.length ? '?' + rest.join('?') : '';
            const segments = pathPart.replace(/\\/g, '/').split('/').filter(Boolean);
            const canonical = segments.map((segment, index) => {
                const isLast = index === segments.length - 1;
                const lower = segment.toLowerCase();
                if (isLast && GAME_FILE_NAME_CASE[lower]) return GAME_FILE_NAME_CASE[lower];
                return GAME_PATH_SEGMENT_CASE[lower] || lower;
            });
            return canonical.join('/') + suffix;
        }

        // Builds a same-origin URL for a game file. The catalog stores paths
        // relative to the REPO ROOT, so a leading "./" or "/" is stripped, then
        // the result is re-based onto the app's own directory. Without the
        // re-basing you get "/games/games/..." (double prefix) or
        // "//games/..." (protocol-relative, which the browser treats as
        // http://games/... — a different host entirely).
        function resolveGameUrl(pathOrUrl) {
            const raw = String(pathOrUrl || '').trim();
            if (!raw) return '';
            // Absolute URLs, data: and blob: are used as-is.
            if (/^(https?:|data:|blob:)/i.test(raw)) return raw;

            // A protocol-relative URL ("//host/x") is a DIFFERENT origin, not a
            // local file, so it must never be rebased onto the app directory.
            if (raw.startsWith('//')) return raw;

            // Strip any leading "./" or "/" so the path is repo-root relative,
            // and fix the casing before anything is requested from the host.
            let cleaned = canonicalGamePath(raw.replace(/^\.\//, '').replace(/^\/+/, ''));
            if (!cleaned) return '';

            // Collapse an accidentally duplicated "games/games/..." prefix, so
            // editing a catalog path that way still resolves.
            while (/^games\/games\//i.test(cleaned)) cleaned = cleaned.slice(6);

            const base = getAppBasePath();
            return base + cleaned;
        }

        // resolveGameUrl() now always returns a path under the app's own
        // directory, so it is correct on a sub-path and on disk alike. This
        // wrapper remains for the call sites that expect a "build" step.
        function buildGameUrl(pathOrUrl) {
            return resolveGameUrl(pathOrUrl);
        }

        // ── game availability preflight ──────────────────────────────────────
        // A single-page app cannot be told by the browser that an <iframe> 404'd:
        // no `error` event fires and the load event succeeds, so the frame simply
        // renders GitHub Pages' "That page isn't in the arena" document and the
        // player is left staring at it. Fetching the file first turns a silen
        // 404 into a sentence the player can act on, and keeps the failure inside
        // our own UI instead of inside the iframe.
        const gameAvailabilityCache = new Map();

        async function checkGameFileAvailable(url) {
            if (!url) return false;
            if (gameAvailabilityCache.has(url)) return gameAvailabilityCache.get(url);
            const check = (async () => {
                const controller = new AbortController();
                const timeout = setTimeout(() => controller.abort(), 3500);
                try {
                    // HEAD first: GitHub Pages answers it for static files, and
                    // it avoids downloading a multi-megabyte bundle twice.
                    let res = await fetch(url, { method: 'HEAD', cache: 'no-store', signal: controller.signal });
                    if (res.status === 404 || res.status === 410) return false;
                    if (res.status === 405 || res.status === 501) {
                        res = await fetch(url, { method: 'GET', cache: 'no-store', signal: controller.signal });
                        if (res.status === 404 || res.status === 410) return false;
                    }
                    // Some static hosts and browser/proxy stacks refuse HEAD
                    // outright, or respond with 403/503/other transient statuses
                    // even though the game file is present and valid. Treat those
                    // as "unknown, not definitively missing" and let the iframe
                    // itself prove whether the page can actually render.
                    return res.ok || ![404, 410].includes(res.status);
                } catch (e) {
                    // A CORS or offline failure is not proof the file is missing;
                    // let the iframe try rather than blocking a working game.
                    console.warn('[OddZone] Game availability check failed for', url, e);
                    return true;
                } finally {
                    clearTimeout(timeout);
                }
            })();
            gameAvailabilityCache.set(url, check);
            return check;
        }

        function showArenaLoading(game, message = 'Loading game…') {
            const title = document.getElementById('arena-game-title');
            const badge = document.getElementById('arena-mode-badge');
            const text = document.getElementById('arena-loading-text');
            if (title) title.textContent = game?.title || '8-Ball Pool';
            if (badge) badge.textContent = message;
            if (text) text.textContent = message;
            document.getElementById('game-iframe')?.classList.add('hidden');
            document.getElementById('oddzone-game-frame')?.classList.add('hidden');
            document.getElementById('external-game-container')?.classList.remove('hidden');
            const indicator = document.getElementById('arena-loading-indicator');
            if (indicator) {
                indicator.classList.remove('hidden');
                indicator.classList.add('flex');
            }
            document.getElementById('game-arena-modal')?.classList.remove('hidden');
        }

        function hideArenaLoading() {
            const indicator = document.getElementById('arena-loading-indicator');
            if (indicator) {
                indicator.classList.add('hidden');
                indicator.classList.remove('flex');
            }
        }

        function launchGameModule(mode) {
            const game = GAME_CATALOG.find(candidate => candidate.id === selectedGameId);
            if (!game) return;

            // A launch always supersedes whatever the previous one left behind:
            // a stale pendingLaunchInfo would start a timed match for the OLD
            // game id the moment the new frame loaded.
            pendingLaunchInfo = null;
            pendingLaunchMode = mode;
            pendingLaunchInfo = { mode, gameId: game.id };

            // External games open in the iframe
            if (game.isExternal) {
                document.getElementById('arena-game-title').innerText = game.title;
                document.getElementById('arena-mode-badge').innerText = mode === 'practice' ? 'Practice · External' : 'Free Play';
                document.getElementById('oddzone-game-frame').classList.add('hidden');
                document.getElementById('game-iframe').classList.remove('hidden');
                document.getElementById('game-scoreboard').classList.add('hidden');
                // Same re-basing as buildGameUrl(): a root-relative url here
                // would escape the project directory on GitHub Pages.
                document.getElementById('game-iframe').src = resolveGameUrl(game.url);
                document.getElementById('game-arena-modal').classList.remove('hidden');
                // External modules start as soon as they load; the player is
                // never parked on a start overlay first.
                const overlay = document.getElementById('arena-tap-to-start-overlay');
                if (overlay) overlay.classList.add('hidden');
                pendingLaunchInfo = { mode, gameId: game.id };
                pendingLaunchMode = mode;
                startTimedMatch(mode, null, game.id);
                return;
            }

            const launchToken = ++gameLaunchToken;
            clearInterval(matchTimerInterval);
            clearTimeout(matchFinishFallback);
            activeTimedMatch = null;
            showArenaLoading(game, 'Loading game…');
            verifyGameFileThenLaunch(game, mode, launchToken);
        }

        // Confirms the game file is really published before the arena is shown,
        // so a missing file reports itself instead of rendering a 404 page
        // inside the play area.
        async function verifyGameFileThenLaunch(game, mode, launchToken) {
            const url = buildGameUrl(game.path);
            const available = await checkGameFileAvailable(url);
            // The player may have backed out, or started another game, while the
            // check was in flight.
            if (gameLaunchToken !== launchToken || selectedGameId !== game.id) return;
            if (!available) {
                showGameLoadError(game, `The game file is not on the server (${game.path}).`);
                return;
            }
            startArenaLaunch(game, mode, launchToken);
        }

        function startArenaLaunch(game, mode, launchToken) {
            // Every arena run is a timed run, free play included. A free rack
            // with no clock had no header score and no result to record: the
            // player could lose and nothing was ever banked. Free play now uses
            // the same 2-minute run clock as practice, so the header score is
            // live and a loss submits the score automatically.
            const isTimedMode = true;
            pendingTimedMatchMode = mode;
            // 8-Ball keeps its own HUD; every other game shows the header
            // scoreboard with the LIVE score, which is what the player watches.
            document.getElementById('game-scoreboard').classList.toggle('hidden', game.id === '8ball');
            const badgeLabel = game.id === '8ball'
                ? (mode === 'practice' ? '1-Minute Practice' : mode === 'stake' ? '1-Minute Run · async 1v1' : 'Free Play')
                : (mode === 'practice' ? '2-Minute Practice' : mode === 'stake' ? '1v1 Stake Duel' : '2-Minute Run');
            document.getElementById('arena-game-title').innerText = game.title;
            document.getElementById('arena-mode-badge').innerText = badgeLabel;
            pendingLaunchMode = mode;
            hideRunResultOverlay();
            document.getElementById('arena-tap-to-start-overlay')?.classList.add('hidden');
            document.getElementById('external-game-container').classList.remove('hidden');
            document.getElementById('game-iframe').classList.add('hidden');
            document.getElementById('oddzone-game-frame').classList.remove('hidden');
            document.getElementById('oddzone-game-frame').removeAttribute('srcdoc');
            const frame = document.getElementById('oddzone-game-frame');
            frame.onload = async () => {
                let href = '';
                try { href = frame.contentWindow?.location?.href || ''; } catch (e) {}
                // A blank/unloaded document is not this game: never start a
                // run for it (that is how "Play Again" finished instantly).
                if (!href || href === 'about:blank') return;
                if (gameLaunchToken !== launchToken || selectedGameId !== game.id) return;
                // GitHub Pages serves 404.html for a missing file. The load even
                // still fires and no `error` event ever does, so without this
                // check the player would get the 404 page with a "TAP TO START"
                // overlay on top of it and no explanation.
                let frameTitle = '';
                let frameText = '';
                try {
                    frameTitle = frame.contentDocument?.title || '';
                    frameText = frame.contentDocument?.body?.innerText || '';
                } catch (e) { /* cross-origin frame: cannot inspect, assume fine */ }
                if (/page not found/i.test(frameTitle) || /isn't in the arena/i.test(frameText)) {
                    showGameLoadError(game, `The server returned its 404 page for ${game.path}.`);
                    return;
                }
                hideArenaLoading();
                // Go STRAIGHT into play. The old flow forced the player to
                // press "Tap to Start" on an overlay before the module would
                // even begin -- and a module that could not accept the start
                // message left them staring at it. The module is started now,
                // as soon as it has loaded, and play begins on its own.
                pendingLaunchInfo = { mode, gameId: game.id };
                pendingTimedMatchMode = mode;
                // The arena clock starts BEFORE the start hand-off starts the
                // game. A module can report its very first loss within a few
                // frames of starting; with the clock created afterwards that
                // result landed on a null activeTimedMatch and was dropped.
                startTimedMatch(mode, null, game.id);
                startArenaMatchNow();
            };
            frame.src = `${encodeURI(buildGameUrl(game.path))}?${buildGameQuery(game, mode)}`;
            document.getElementById('game-arena-modal').classList.remove('hidden');
            frame.onerror = () => showGameLoadError(game, `Could not load ${game.path}.`);
            // The start overlay is only a safety net: every launch path hides
            // it, so it can never sit on top of a live table.
            document.getElementById('arena-tap-to-start-overlay')?.classList.add('hidden');
            document.getElementById('game-scoreboard').classList.toggle('hidden', !isTimedMode || game.id === '8ball');
        }

        // Query string for a game iframe.
        //
        // Stake-backed 8-Ball uses a shared saved table and an authenticated
        // seat; other game modules keep the plain cache-busting parameter.
        //
        // Seat is decided by who created the challenge: the creator is Player 1
        // (host, breaks) and the player who accepted is Player 2 (guest).
        //
        // Stake-backed 8-Ball uses one shared pool_matches row. `asyncMatchId`
        // identifies that row; `turnSeat` identifies which authenticated
        // participant is opening it.
        function buildGameQuery(game, mode) {
            const params = new URLSearchParams();
            params.set('oddzoneRun', String(Date.now()));
            // The pool room is labelled with its host's real name, so a guest
            // can see who they are playing and the matchmaker can recognise a
            // player's own room.
            if (game && game.id === '8ball' && mode === 'stake' && activeUser?.name) {
                params.set('userName', String(activeUser.name));
            }
            const isLiveDuel = mode === 'stake' && game && game.id === '8ball';
            if (isLiveDuel) {
                const challenge = activeStakeChallenge;
                const challengeId = challenge && challenge.id ? String(challenge.id) : '';
                if (challengeId) {
                    // Player B joins the shared saved table using their own
                    // participant challenge row.
                    if (challenge.opponentScoreWaiting) {
                        params.set('matchId', String(challenge.sharedMatchId || challengeId));
                        params.set('asyncMatchId', String(challenge.sharedMatchId || challengeId));
                        params.set('seat', '1');
                        params.set('turnBased', '1');
                        params.set('turnSeat', '1');
                        params.set('event', 'rival');
                        if (challenge.opponentName) params.set('opponentName', String(challenge.opponentName));
                        const myId = (activeUser && activeUser.id) ? String(activeUser.id) : '';
                        if (myId) params.set('userId', myId);
                        return params.toString();
                    }
                    const me = (activeUser && activeUser.id) ? String(activeUser.id) : '';
                    // The host is always Player A and opens the first turn.
                    params.set('matchId', challengeId);
                    params.set('seat', '0');
                    params.set('turnBased', '1');
                    params.set('turnSeat', '0');
                    // Both seats share one async table; Player A may play before
                    // Player B accepts the challenge.
                    params.set('asyncMatchId', String(challenge.sharedMatchId || challengeId));
                    if (Number.isFinite(Number(challenge.opponentScore))) {
                        params.set('bankedScore', String(Math.max(0, Math.floor(Number(challenge.opponentScore)))));
                    }
                    if (challenge.opponentName) params.set('opponentName', String(challenge.opponentName));
                    if (me) params.set('userId', me);
                }
            }
            return params.toString();
        }

        async function savePracticeScore(result) {
            const score = Math.max(0, Math.floor(Number(result.score) || 0));
            const savedResult = {
                clientRunId: createStakeRequestId(),
                practiceSynced: false,
                game: GAME_CATALOG.find(game => game.id === result.gameId)?.title || 'Arcade Game',
                gameId: result.gameId,
                mode: result.mode,
                playerName: activeUser.name,
                playerEmail: activeUser.email,
                score,
                durationSeconds: result.durationSeconds,
                completedAt: result.completedAt
            };
            const scores = readLocalPracticeScores();
            scores.unshift(savedResult);
            saveLocalPracticeScores(scores);
            if (activeUser.id && !activeUser.isGuest && Array.isArray(serverPracticeScores)) {
                serverPracticeScores = [savedResult, ...serverPracticeScores].slice(0, 50);
            }
            practiceLeaderboardCache.clear();
            const badge = document.getElementById('arena-mode-badge');
            if (badge) badge.innerText = `${savedResult.game} · ${score.toLocaleString()} pts`;
            // Refresh every place the score surfaces so the number the player
            // just earned shows up immediately.
            renderDashboardScores();
            renderLocalScores();
            renderLocalScoreLeaderboard();
            renderProfileStats();
            updatePracticeDashboard();

            if (!activeUser.id || activeUser.isGuest) return;
            const client = getSupabaseAuthClient();
            if (!client) {
                setPracticeSyncStatus('Practice score saved on this device; reconnect to sync it.', true);
                return;
            }
            try {
                const { data, error } = await client.rpc('record_practice_score', {
                    p_client_run_id: savedResult.clientRunId,
                    p_game_id: savedResult.gameId,
                    p_score: score,
                    p_duration_seconds: Math.min(120, Math.max(1, Number(savedResult.durationSeconds) || 120))
                });
                if (error) throw error;
                if (!data?.id || data.client_run_id !== savedResult.clientRunId) {
                    throw new Error('The server did not confirm the saved practice score.');
                }

                savedResult.practiceSynced = true;
                markLocalPracticeScoreSynced(savedResult.clientRunId);
                serverPracticeScores = [
                    practiceScoreFromServer(data),
                    ...(serverPracticeScores || []).filter(item => item.clientRunId !== savedResult.clientRunId)
                ].slice(0, 50);
                practiceLeaderboardCache.clear();
                setPracticeSyncStatus('Practice score saved to your account.');
                renderDashboardScores();
                renderProfileStats();
            } catch (error) {
                console.warn('Could not save practice score to the server:', error);
                setPracticeSyncStatus(error?.message || 'Practice score is saved locally and will retry on your next sign in.', true);
            }
        }

        function renderProfileStats() {
            const trialsNode = document.getElementById('profile-trials');
            const bestNode = document.getElementById('profile-best');
            if (!trialsNode || !bestNode) return;
            const scores = readPracticeScores().filter(result =>
                !result.playerEmail || result.playerEmail.toLowerCase() === (activeUser.email || '').toLowerCase()
            );
            const best = scores.reduce((highest, result) => Math.max(highest, Number(result.score || 0)), 0);
            trialsNode.textContent = String(scores.length);
            bestNode.textContent = `${best.toLocaleString()} pts`;
            renderProfileRecentActivity();
        }

        // Start-of-run score problems: a module that has not installed its
        // reader yet, or a reader that still reports the PREVIOUS run's total,
        // used to be banked as this run's starting score. `peakBeforeRun` is
        // the highest value seen while the frame was still booting; the first
        // real report that drops below it is the new rack's 0 and clears it.
        let preRunScorePeak = 0;
        let preRunScoreIgnored = false;
        // The last score a module actually reported. Used when a module has no
        // __oddzoneReadScore reader (the message bridge is its only path).
        let lastReportedScore = 0;

        function readActiveGameScore() {
            const gameFrame = document.getElementById('oddzone-game-frame');
            try {
                const scoreReader = gameFrame?.contentWindow?.__oddzoneReadScore;
                if (typeof scoreReader !== 'function') {
                    // No reader in the module: the postMessage bridge is the
                    // score source, and ignoring it froze the header at 0.
                    return Math.max(0, Math.floor(Number(lastReportedScore) || 0));
                }
                const score = Number(scoreReader.call(gameFrame.contentWindow));
                if (!Number.isFinite(score)) return activeGameScore;
                const normalised = Math.max(0, Math.floor(score));
                if (!preRunScoreIgnored) {
                    // Still booting: remember the high-water mark, do not bank it.
                    preRunScorePeak = Math.max(preRunScorePeak, normalised);
                    return 0;
                }
                if (normalised < preRunScorePeak) {
                    // The module restarted its own counter: this is the fresh
                    // run, not a leftover from the rack before it.
                    preRunScorePeak = normalised;
                }
                return normalised;
            } catch (error) {
                return activeGameScore;
            }
        }

        // Reads the live score, but never lets it fall below what has already
        // been banked. A game that restarts (or resets itself) drops its own
        // counter to 0, which used to erase the player's progress mid-run.
        function readTimedGameScore() {
            const live = readActiveGameScore();
            return Math.max(bankedGameScore, live);
        }

        // A loss now ends the run and submits the score IMMEDIATELY.
        //
        // This used to bank the score and silently restart the game for the
        // whole remaining clock, so a player who crashed never saw a result
        // and their score was never recorded. Failing *is* the result:
        // finalise the match here, and the post-game screen offers another run.
        function handleGameOverInsideRun() {
            if (!activeTimedMatch || activeTimedMatch.ending || activeTimedMatch.completed) return;
            if (activeTimedMatch.awaitingRestart) return;
            const finalScore = readTimedGameScore();
            bankedGameScore = finalScore;
            activeGameScore = finalScore;
            updateScoreboard(finalScore);
            activeTimedMatch.lost = true;
            // Free play and practice: endTimedMatch() banks and records the
            // score on the spot (recordFreeRunScore / savePracticeScore). Stake
            // duels settle through the challenge, exactly as before.
            endTimedMatch();
        }

        // The header score element is the single place the live score lands.
        // Writing it only on change keeps the number stable and makes a stale
        // or zeroed paint impossible.
        let shownHeaderScore = -1;
        function updateScoreboard(score) {
            const value = Math.max(0, Math.floor(Number(score) || 0));
            const scoreElem = document.getElementById('match-score');
            if (scoreElem) scoreElem.textContent = value.toLocaleString();
            shownHeaderScore = value;
        }

        function showGameOverBanner() {
            const badge = document.getElementById('arena-mode-badge');
            if (!badge) return;
            badge.innerText = 'Game over — score saved, restarting…';
            clearTimeout(gameOverBannerTimer);
            gameOverBannerTimer = setTimeout(() => {
                if (!activeTimedMatch) return;
                badge.innerText = activeTimedMatch.mode === 'practice'
                    ? '2-Minute Practice'
                    : 'Match in progress';
            }, 2500);
        }

        function restartGameAfterLoss() {
            clearTimeout(gameRestartTimer);
            const delay = 700;
            gameRestartTimer = setTimeout(() => {
                if (!activeTimedMatch || activeTimedMatch.ending) return;
                try {
                    const frame = document.getElementById('oddzone-game-frame');
                    frame.contentWindow.__oddzoneStart?.();
                    // Modules that only listen on window (rather than exposing
                    // __oddzoneStart) restart from this message.
                    frame.contentWindow.postMessage({ type: 'oddzone:start' }, '*');
                } catch (e) { /* cross-origin game — nothing we can do */ }
                // Clear the guard whether or not the game accepted the restart,
                // so a game that cannot be restarted does not freeze the run.
                setTimeout(() => {
                    if (activeTimedMatch) activeTimedMatch.awaitingRestart = false;
                }, 400);
            }, delay);
        }

        function startTimedMatch(mode, matchId = null, gameId = selectedGameId) {
            clearInterval(matchTimerInterval);
            clearTimeout(matchFinishFallback);
            clearTimeout(gameRestartTimer);
            clearTimeout(gameOverBannerTimer);
            pendingTimedMatchMode = null;
            // A fresh run starts with nothing banked. Whatever the frame holds
            // right now is either 0 or the previous run's leftover total -- a
            // module restarts its own counter AFTER this point. Banking it
            // here made every game start at the last score instead of 0.
            preRunScorePeak = 0;
            preRunScoreIgnored = false;
            lastReportedScore = 0;
            activeGameScore = 0;
            bankedGameScore = 0;
            // 8-Ball Pool runs on the strict one-minute clock, started by the
            // game itself on the first shot; every other game keeps 2 minutes.
            const runDurationMs = gameId === '8ball' ? POOL_RUN_DURATION_MS : MATCH_DURATION_MS;
            const formatRunDuration = () => gameId === '8ball' ? '01:00' : '02:00';
            // A live 2-player duel must not burn its clock while the rival is
            // still connecting: the game module raises the "Waiting for
            // Opponent" overlay and only calls __oddzoneMatchReady() once
            // presence confirms both seats are in the room. Until then the
            // match is HELD — created, displayed, but with no deadline.
            //
            // …UNLESS pairMatchId is set. A live duel that was paired with an
            // ASYNC challenger already holds a finished rack ("score & play
            // solo"): score_waiting tells us whose turn is already banked, and
            // idle_waiting is how long they have been away. There is nobody to
            // wait for -- the opponent's score is on the row -- so the clock
            // starts immediately and the game module re-racks or plays the
            // other seat's turn (see bootLiveDuel() in 8-ball-pool.html).
            // An 8-Ball run ALWAYS starts held: its one minute begins on the
            // player's first shot, never on load and never while a rival is
            // still connecting. The game calls __oddzoneStart()/reports the
            // first shot and releaseHeldMatch() takes it from there.
            const holdForOpponent = (mode === 'stake' && !!matchId && isLiveDuelGame(gameId))
                || (gameId === '8ball' && (mode === 'stake' || mode === 'practice'));
            activeTimedMatch = {
                mode,
                matchId,
                gameId,
                deadline: holdForOpponent ? null : performance.now() + runDurationMs,
                durationMs: runDurationMs,
                held: holdForOpponent,
                ending: false,
                completed: false,
                restarts: 0,
                pairMatchId: null
            };
            document.getElementById('scoreboard-mode').innerText = gameId === '8ball' ? '1-Minute Run' : '2-Minute Match';
            document.getElementById('scoreboard-player').innerText = activeUser.name;
            updateScoreboard(activeGameScore);
            document.getElementById('match-timer').innerText = formatRunDuration();
            // Every non-pool run shows the live header score; the pool module
            // draws its own HUD on the table.
            document.getElementById('game-scoreboard').classList.toggle('hidden', gameId === '8ball');
            if (holdForOpponent) {
                document.getElementById('arena-mode-badge').innerText = 'Waiting for opponent…';
                document.getElementById('match-timer').classList.add('held');
                return;   // no interval yet — the clock starts in releaseHeldMatch()
            }
            if (activeTimedMatch.pairMatchId) {
                // The clock is the player's own run, not a countdown to an
                // opponent: say so, and keep it in live green.
                document.getElementById('arena-mode-badge').innerText = '1v1 Stake Duel · Your run';
                document.getElementById('scoreboard-mode').innerText = 'Stake · Solo run';
            }
            updateMatchTimer();
            matchTimerInterval = setInterval(updateMatchTimer, 100);
        }

        // True for the modules that support a live real-time duel.
        function isLiveDuelGame(gameId) {
            return gameId === '8ball';
        }

        // Read the pool module's run state without trusting it to exist: the
        // frame can still be booting (or be a different game entirely).
        function readPoolRunInfo() {
            const frame = document.getElementById('oddzone-game-frame');
            try {
                const win = frame && frame.contentWindow;
                if (!win || typeof win.__oddzoneRunInfo !== 'function') return null;
                return win.__oddzoneRunInfo() || null;
            } catch (e) { return null; }
        }

        // Start or mirror the clock owned by the active 8-Ball mode.
        function releasePoolRunClock() {
            // Only an 8-Ball match has a held pool clock. Returning false for
            // every other game is what let a non-pool run stay "held" forever:
            // the run clock never started and the match was never finalised.
            if (!activeTimedMatch || activeTimedMatch.gameId !== '8ball') return false;
            const info = readPoolRunInfo();
            if (info?.turnBased) {
                pendingLaunchInfo = null;
                activeTimedMatch.poolTurnBased = true;
                activeTimedMatch.held = false;
                activeTimedMatch.deadline = null;
                preRunScoreIgnored = true;
                document.getElementById('match-timer').classList.remove('held');
                const badge = document.getElementById('arena-mode-badge');
                if (badge) badge.innerText = '8-Ball Pool · per-shot clock';
                clearInterval(matchTimerInterval);
                updateMatchTimer();
                matchTimerInterval = setInterval(updateMatchTimer, 100);
                return true;
            }
            if (!activeTimedMatch.held) return false;
            if (info && info.timed === false) {
                // An untimed friendly rack: show it, but never count down.
                activeTimedMatch.held = true;
                return false;
            }
            pendingLaunchInfo = null;
            releaseHeldMatch();
            const badge = document.getElementById('arena-mode-badge');
            if (badge) badge.innerText = activeTimedMatch.mode === 'practice'
                ? '1-Minute Practice'
                : '1-Minute Run · score locked when it ends';
            return true;
        }

        // Park a running clock back at full time while the opponent connects.
        // Safe to call repeatedly; does nothing once the match is live or over.
        function holdMatchWhileWaiting() {
            if (!activeTimedMatch || activeTimedMatch.ending || activeTimedMatch.completed) return false;
            if (activeTimedMatch.held) return true;
            activeTimedMatch.held = true;
            activeTimedMatch.deadline = null;
            clearInterval(matchTimerInterval);
            matchTimerInterval = null;
            document.getElementById('match-timer').innerText =
                activeTimedMatch.gameId === '8ball' ? '01:00' : '02:00';
            document.getElementById('match-timer').classList.add('held');
            document.getElementById('arena-mode-badge').innerText = 'Waiting for opponent…';
            return true;
        }

        // Start the clock for a match that was created while waiting.
        // Called by the game iframe (via postMessage) once presence confirms
        // the opponent has joined and the waiting overlay is dismissed.
        function releaseHeldMatch() {
            if (!activeTimedMatch || !activeTimedMatch.held) return false;
            activeTimedMatch.held = false;
            // The run is live from here: the frame's boot guard is over, so its
            // counter is this rack's score and not the previous one's.
            preRunScoreIgnored = true;
            activeTimedMatch.deadline = performance.now()
                + (activeTimedMatch.durationMs || MATCH_DURATION_MS);
            document.getElementById('match-timer').classList.remove('held');
            document.getElementById('arena-mode-badge').innerText = activeTimedMatch.gameId === '8ball'
                ? (activeTimedMatch.mode === 'practice' ? '1-Minute Practice' : '1-Minute Run')
                : (activeTimedMatch.mode === 'practice' ? '2-Minute Practice' : 'Match in progress');
            clearInterval(matchTimerInterval);
            updateMatchTimer();
            matchTimerInterval = setInterval(updateMatchTimer, 100);
            return true;
        }

        function checkActiveGameLoss() {
            const frame = document.getElementById('oddzone-game-frame');
            if (!frame || !frame.contentWindow) return false;
            try {
                if (typeof frame.contentWindow.__oddzoneIsOver === 'function') {
                    if (frame.contentWindow.__oddzoneIsOver()) return true;
                }
                if (frame.contentWindow.__oddzoneIsOver === true) return true;
                const doc = frame.contentDocument || frame.contentWindow.document;
                if (!doc) return false;
                const modal = doc.getElementById('game-over-modal');
                if (modal && window.getComputedStyle(modal).display !== 'none' && !modal.classList.contains('hidden')) return true;
                const starGameOver = doc.getElementById('gameOverScreen');
                if (starGameOver && !starGameOver.classList.contains('hidden')) return true;
            } catch(e) {}
            return false;
        }

        function updateMatchTimer() {
            if (!activeTimedMatch || activeTimedMatch.ending) return;
            let poolInfo = null;
            if (activeTimedMatch.gameId === '8ball') {
                poolInfo = readPoolRunInfo();
                if (poolInfo?.turnBased) activeTimedMatch.poolTurnBased = true;
                if (activeTimedMatch.poolTurnBased) {
                    if (Number.isFinite(Number(poolInfo?.shotRemaining))) {
                        const secs = Math.max(0, Math.ceil(Number(poolInfo.shotRemaining)));
                        document.getElementById('match-timer').innerText =
                            `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
                    }
                    return;
                }
            }
            if (activeTimedMatch.held) return; // created, but waiting for the opponent
            if (isGamePaused) return; // hold timer during pause

            const liveScore = readActiveGameScore();
            if (liveScore > bankedGameScore) bankedGameScore = liveScore;
            activeGameScore = bankedGameScore;
            if (activeGameScore > lastReportedScore) lastReportedScore = activeGameScore;
            // The header must always show the score as it is earned -- both the
            // big number and the mode line's running total. Write the DOM only
            // when the number changes, so a 10 Hz tick cannot fight the paint.
            if (shownHeaderScore !== activeGameScore) updateScoreboard(activeGameScore);
            if (activeTimedMatch.gameId !== '8ball' && !activeTimedMatch.lost) {
                const modeEl = document.getElementById('scoreboard-mode');
                if (modeEl) {
                    modeEl.innerText = activeTimedMatch.mode === 'stake' ? '1v1 Stake Duel' : '2-Minute Match';
                }
            }

            if (checkActiveGameLoss()) {
                handleGameOverInsideRun();
                return;
            }
            // 8-Ball: the module owns the one-minute clock (it starts on the
            // first shot and stops at zero). Mirror its number so the scoreboard
            // never disagrees with the table HUD, and let it end the run.
            if (activeTimedMatch.gameId === '8ball') {
                const info = readPoolRunInfo();
                if (info && info.started === false) return;   // clock has not begun
                if (info && Number.isFinite(info.remaining)) {
                    const secs = Math.max(0, Math.ceil(info.remaining));
                    document.getElementById('match-timer').innerText =
                        `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
                    return;   // the module finalises the run itself at zero
                }
                // No answer from the module: fall through to the arena clock.
            }
            const remainingMs = Math.max(0, activeTimedMatch.deadline - performance.now());
            const remainingSeconds = Math.ceil(remainingMs / 1000);
            const minutes = Math.floor(remainingSeconds / 60).toString().padStart(2, '0');
            const seconds = (remainingSeconds % 60).toString().padStart(2, '0');
            document.getElementById('match-timer').innerText = `${minutes}:${seconds}`;
            if (remainingMs === 0) endTimedMatch();
        }

        function endTimedMatch() {
            if (!activeTimedMatch || activeTimedMatch.ending) return;
            activeTimedMatch.ending = true;
            clearTimeout(gameRestartTimer);
            clearTimeout(gameOverBannerTimer);
            document.getElementById('match-timer').innerText = '00:00';
            document.getElementById('arena-mode-badge').innerText = 'Finalizing score...';
            const gameFrame = document.getElementById('oddzone-game-frame');
            try {
                gameFrame.contentWindow.__oddzoneEnd?.();
            } catch (error) {
                console.error('Unable to stop the active game cleanly', error);
            }
            // __oddzoneEnd() can zero the game's own counter (that is how these
            // games freeze the board), so take the banked high-water mark too.
            // The live reading is only honoured once the boot guard is clear:
            // before that it is the previous rack's leftover total.
            const liveScore = preRunScoreIgnored ? readActiveGameScore() : 0;
            const finalScore = Math.max(bankedGameScore, liveScore);
            activeGameScore = finalScore;
            bankedGameScore = finalScore;
            finishTimedMatch(finalScore).catch(error => {
                console.error('Could not finalise the timed match:', error);
            });
        }

        async function finishTimedMatch(score) {
            if (!activeTimedMatch || activeTimedMatch.completed) return;
            activeTimedMatch.completed = true;
            clearInterval(matchTimerInterval);
            clearTimeout(matchFinishFallback);
            const completedAt = new Date().toISOString();
            const matchMode = activeTimedMatch.mode;
            const matchGameId = activeTimedMatch.gameId;
            const activeTimedMatchLost = activeTimedMatch.lost === true;
            if (matchMode === 'stake' && matchGameId === '8ball') {
                const frame = document.getElementById('oddzone-game-frame');
                try {
                    if (frame?.contentWindow?.__oddzonePoolOwnsResult?.()
                        || frame?.contentWindow?.__oddzoneTurnBased?.()) {
                        activeTimedMatch = null;
                        const badge = document.getElementById('arena-mode-badge');
                        if (badge) badge.innerText = 'Pool result saving…';
                        return;
                    }
                } catch (error) {
                    console.error('Unable to verify Pool result ownership.', error);
                }
            }
            activeTimedMatch = null;

            if (matchMode === 'stake' && activeStakeChallenge) {
                // Submit score for stake challenge
                const challenge = activeStakeChallenge;
                challenge.score = score;
                challenge.status = 'queued';

                // Close game, open matchmaking modal
                closeGameArena();
                const mm = document.getElementById('matchmaking-modal');
                if (mm) mm.classList.remove('hidden');
                const titleEl = document.getElementById('matchmaking-status-title');
                const subEl = document.getElementById('matchmaking-status-sub');
                const homeBtn = document.getElementById('matchmaking-home-btn');
                const cancelBtn = document.getElementById('matchmaking-cancel-btn');
                const playMoreBtn = document.getElementById('matchmaking-play-more-btn');
                const doneBtn = document.getElementById('matchmaking-done-btn');
                const scoreYou = document.getElementById('match-score-you');
                const breakdown = document.getElementById('matchmaking-score-breakdown');
                const retryBtn = document.getElementById('matchmaking-retry-score-btn');
                const wasSolo = challenge.wasSolo === true;
                if (titleEl) titleEl.textContent = wasSolo ? 'Score Banked' : 'Searching for Opponent...';
                if (subEl) subEl.textContent = wasSolo
                    ? `Your solo score of ${score.toLocaleString()} pts is banked. It will be matched against another player's score at ₦${challenge.stake.toLocaleString()}.`
                    : `Your score: ${score.toLocaleString()} pts. Looking for another player at ₦${challenge.stake.toLocaleString()}...`;
                if (scoreYou) scoreYou.textContent = score.toLocaleString();
                if (breakdown) breakdown.classList.remove('hidden');
                if (homeBtn) homeBtn.classList.remove('hidden');
                if (cancelBtn) cancelBtn.classList.remove('hidden');
                if (playMoreBtn) playMoreBtn.classList.add('hidden');
                if (doneBtn) doneBtn.classList.add('hidden');
                if (retryBtn) retryBtn.classList.add('hidden');

                // Settle server-side via settle_duel().
                //
                // The old code did all of this in the browser: it wrote the
                // score, re-queried for an opponent, decided the winner and
                // then added the payout to wallet_balance itself. Two players
                // queueing at the same instant could both read the same
                // opponent row and both get paid, and the balance write was
                // freely editable in DevTools. settle_duel() does all of it in
                // one locked, server-side transaction.
                const client = getSupabaseAuthClient();
                if (client && activeUser.id) {
                    let settled = null;
                    try {
                        const { data, error } = await client.rpc('settle_duel', {
                            p_challenge_id: challenge.id,
                            p_score: score
                        });
                        if (error) throw error;
                        settled = data;
                    } catch (e) {
                        console.warn('settle_duel failed:', e);
                        if (subEl) {
                            subEl.textContent = 'Could not reach the server to submit your score. Your stake is safe — please try again.';
                        }
                        if (retryBtn) retryBtn.classList.remove('hidden');
                    }

                    if (settled && settled.matched) {
                        if (retryBtn) retryBtn.classList.add('hidden');
                        if (mm) mm.classList.add('hidden');

                        // The opponent identity arrives in the settle response
                        // too, so the card does not depend on a profiles read.

                        // The server already snapshotted the opponent at match
                        // time, so no extra read is needed here.
                        let oppName = settled.opponent_name || 'Opponent';
                        let oppAvatar = settled.opponent_avatar || '';
                        if (settled.opponent_id && (oppName === 'Opponent' || !oppAvatar)) {
                            const profile = await fetchOpponentProfile(settled.opponent_id);
                            oppName = oppName === 'Opponent' ? profile.name : oppName;
                            oppAvatar = oppAvatar || profile.avatar;
                        }

                        showMatchResultModal({
                            gameId: challenge.gameId,
                            stake: challenge.stake,
                            payout: challenge.payout,
                            myScore: Number(settled.your_score ?? score),
                            oppScore: settled.opponent_score || 0,
                            oppName: oppName,
                            oppAvatar: oppAvatar,
                            winnerId: settled.is_tie ? null : (settled.won ? activeUser.id : (settled.opponent_id || 'opponent'))
                        });

                        activeStakeChallenge = null;
                        // The server moved the money, so re-read the balance
                        await refreshWalletFromServer();
                        try {
                            await refreshPracticeXpFromServer();
                        } catch (error) {
                            console.warn('Duel settled, but practice XP could not be refreshed:', error);
                            setPracticeSyncStatus('Duel settled, but practice XP could not be refreshed. It will sync next time.', true);
                        }
                    } else if (settled) {
                        if (retryBtn) retryBtn.classList.add('hidden');
                        // No opponent yet — stay queued and wait for realtime.
                        //
                        // When the pairing already happened, this player is no
                        // searching any more: their opponent simply has no
                        // finished yet. Saying "looking for another player"
                        // here would send them back to the matchmaking board to
                        // queue a second time while a real opponent is already
                        // assigned.
                        // REMOTE ASYNC: the run is over and has been submitted.
                        // The rival is a separate player who may already have
                        // played, or may accept this challenge later -- neither
                        // of those is something to sit and wait for. This screen
                        // is a result, not a waiting room, and it closes here.
                        if (subEl) {
                            subEl.textContent = wasSolo
                                ? `Run submitted: ${score.toLocaleString()} pts. Any player can accept this ₦${challenge.stake.toLocaleString()} challenge and play their own run against it.`
                                : `Run submitted: ${score.toLocaleString()} pts. The winner is decided on the server once both runs are in.`;
                        }
                        if (titleEl) {
                            titleEl.textContent = wasSolo ? 'Score Banked' : 'Run Submitted';
                        }
                        if (homeBtn) homeBtn.classList.remove('hidden');
                        if (cancelBtn) cancelBtn.classList.remove('hidden');
                        if (wasSolo && cancelBtn) cancelBtn.classList.remove('hidden');
                    }
                }
                if (!client && retryBtn) {
                    if (subEl) subEl.textContent = 'Could not reach the server to submit your score. Your stake is safe — retry when connected.';
                    retryBtn.classList.remove('hidden');
                }
                renderActiveChallenges();
                renderDashboardScores();
            } else if (matchMode === 'feedDuel') {
                console.error('Legacy feed duel mode cannot settle money. Start a server-backed challenge instead.');
                alert('This older challenge is not server-backed. Please create or accept a new challenge.');
            } else if (matchMode === 'practice') {
                // Practice mode — save score locally
                await savePracticeScore({
                    score,
                    gameId: matchGameId,
                    mode: matchMode,
                    durationSeconds: 120,
                    completedAt
                });
                showRunResultOverlay(score, activeTimedMatchLost);
            } else if (matchMode === 'free') {
                // Free play has no stake to settle, but the run still counts:
                // record it so it shows in Recent Activity, the profile and the
                // leaderboard immediately. Without this a free-play run (and
                // every run that ENDED because the player crashed) vanished.
                await recordFreeRunScore(score, matchGameId);
                showRunResultOverlay(score, activeTimedMatchLost);
            } else {
                console.error('Unsupported timed match mode:', matchMode);
            }
        }

        // A free-play run is banked the same way a practice run is, but is
        // labelled as free play in the history so the two never mix up.
        async function recordFreeRunScore(score, gameId) {
            const finalScore = Math.max(0, Math.floor(Number(score) || 0));
            const history = readPracticeScores();
            const entry = {
                clientRunId: createStakeRequestId(),
                practiceSynced: false,
                game: GAME_CATALOG.find(game => game.id === gameId)?.title || 'Arcade Game',
                gameId,
                mode: 'free',
                playerName: activeUser?.name || 'Player',
                playerEmail: activeUser?.email || '',
                score: finalScore,
                durationSeconds: 120,
                completedAt: new Date().toISOString()
            };
            saveLocalPracticeScores([entry, ...history].slice(0, 200));
            markLocalPracticeScoreSynced(entry.clientRunId, false);
            const badge = document.getElementById('arena-mode-badge');
            if (badge) badge.innerText = `Score saved · ${finalScore.toLocaleString()} pts`;
            renderDashboardScores();
            renderLocalScores();
            renderLocalScoreLeaderboard();
            renderProfileStats();
            renderProfileRecentActivity();
            updatePracticeDashboard();
            if (!activeUser?.id || activeUser.isGuest) return;
            const client = getSupabaseAuthClient();
            if (!client) return;
            try {
                const { error } = await client.rpc('record_practice_score', {
                    p_client_run_id: entry.clientRunId,
                    p_game_id: String(gameId || 'arcade'),
                    p_score: finalScore,
                    p_duration_seconds: 120
                });
                if (error) throw error;
                markLocalPracticeScoreSynced(entry.clientRunId);
                practiceLeaderboardCache.clear();
            } catch (error) {
                // The local entry is already recorded; the next sign-in retries.
                console.warn('Could not record the free-play score on the server:', error);
            }
        }

        // The end-of-run card for free play and practice. It replaces the old
        // behaviour of silently restarting the game: the player sees the score
        // that was just recorded and decides what happens next.
        function showRunResultOverlay(score, lost) {
            // Never leave a game's own frozen end screen visible under the
            // cards: it offers a "tap to retry" that belongs to the old run.
            hideGameOwnEndScreen();
            const overlay = document.getElementById('run-result-overlay');
            if (!overlay) return;
            const scoreEl = document.getElementById('run-result-score');
            if (scoreEl) scoreEl.textContent = Number(score || 0).toLocaleString();
            const titleEl = document.getElementById('run-result-title');
            if (titleEl) titleEl.textContent = lost ? 'Run Over' : 'Time Up';
            const subEl = overlay.querySelector('p');
            if (subEl) subEl.textContent = lost ? 'You lost this run — your score was saved.' : 'Your run finished — your score was saved.';
            const statusEl = document.getElementById('run-result-status');
            if (statusEl) {
                statusEl.textContent = activeUser?.id && !activeUser.isGuest
                    ? 'Saved to your account'
                    : 'Saved on this device';
            }
            overlay.classList.remove('hidden');
            overlay.classList.add('flex');
        }

        function hideRunResultOverlay() {
            const overlay = document.getElementById('run-result-overlay');
            if (!overlay) return;
            overlay.classList.add('hidden');
            overlay.classList.remove('flex');
        }

        // Modules draw their own "game over" panels (Cave Runner's
        // #game-over-modal, Star Shooter's #gameOverScreen, Pipe Hopper's canvas
        // banner...). Once the arena's result card is up, that panel is a
        // second, stale control surface -- and its "retry" button does nothing
        // for the run. Hide it for the current frame only; a fresh launch
        // reloads the document and restores it.
        function hideGameOwnEndScreen() {
            const frame = document.getElementById('oddzone-game-frame');
            try {
                const doc = frame?.contentDocument;
                if (!doc) return;
                ['game-over-modal', 'gameOverScreen', 'gameoverscreen', 'menu'].forEach(id => {
                    const el = doc.getElementById(id);
                    if (!el) return;
                    // `menu` is Cave Runner's/ Rail Runner's start menu: only hide
                    // it when the module is genuinely showing its end state.
                    if (id === 'menu' && !doc.getElementById('game-over-modal')) return;
                    el.style.display = 'none';
                });
            } catch (error) { /* cross-origin module: nothing to hide */ }
        }

        // "Play Again": same game, same mode, straight back into a live run --
        // never back to a menu.
        function playAgainFromRunResult() {
            hideRunResultOverlay();
            const gameId = selectedGameId;
            if (!gameId || gameId === '8ball') {
                void openPoolMatchmaking();
                return;
            }
            // A game that has finished often freezes its own loop (and may post
            // a final result). Re-entering the SAME document made "Play Again"
            // land straight back on its game-over screen, so the module is
            // loaded fresh: clear the frame first, then launch.
            resetGameFrame();
            // Populate the launch info synchronously: the game start is
            // triggered by the frame's own load, not by the launch caller.
            selectedGameId = gameId;
            launchGameModule(pendingLaunchMode || 'free');
        }

        // Unload whatever module is in the launch frame so the next launch
        // starts from a clean document (no finished loop, no stale globals).
        // The load handler is NOT cleared here: the launch that follows assigns
        // its own, and leaving this frame's handler in place let the blank
        // about:blank document trigger a start for the OLD run.
        function resetGameFrame() {
            clearInterval(matchTimerInterval);
            clearTimeout(matchFinishFallback);
            clearTimeout(gameRestartTimer);
            clearTimeout(gameOverBannerTimer);
            activeTimedMatch = null;
            const frame = document.getElementById('oddzone-game-frame');
            if (!frame) return;
            const previousToken = gameLaunchToken;
            frame.onload = null;
            frame.onerror = null;
            try { frame.src = 'about:blank'; } catch (error) { /* ignore */ }
            // The next launch bumps gameLaunchToken itself; this keeps the
            // frame from being treated as "still mounted" in between.
            if (gameLaunchToken === previousToken) gameLaunchToken++;
        }

        async function retryStakeScoreSubmission() {
            if (stakeScoreRetryInProgress) return;
            const challenge = activeStakeChallenge;
            const score = Number(challenge?.score);
            if (!challenge || !Number.isSafeInteger(score) || score < 0) {
                const subEl = document.getElementById('matchmaking-status-sub');
                if (subEl) subEl.textContent = 'There is no saved score available to retry.';
                return;
            }

            stakeScoreRetryInProgress = true;
            const button = document.getElementById('matchmaking-retry-score-btn');
            if (button) {
                button.disabled = true;
                button.textContent = 'Submitting…';
            }
            activeTimedMatch = { mode: 'stake', gameId: challenge.gameId, completed: false };
            try {
                await finishTimedMatch(score);
            } finally {
                stakeScoreRetryInProgress = false;
                if (button) {
                    button.disabled = false;
                    button.textContent = 'Retry Score Submission';
                }
            }
        }

        function createSkyPatrolGame() {
            // The opening script tag is assembled here rather than written as
            // a literal. The HTML parser ends a script element at the first
            // real close tag it finds inside the text, so these tags are kept
            // out of the source entirely: the generated game still gets them,
            // the outer document never mis-parses one.
            const OPEN_SCRIPT = '<' + 'script>';
            return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><style>
                *{box-sizing:border-box}html,body{width:100%;height:100%;margin:0;overflow:hidden;background:#07111b;color:#e8f4ff;font-family:system-ui,sans-serif}canvas{display:block;width:100%;height:100%;touch-action:none}.help{position:absolute;left:0;right:0;bottom:16px;text-align:center;color:#b8cada;font-size:12px;text-shadow:0 1px 4px #000;pointer-events:none}
                <\/style></head><body><canvas id="field" aria-label="Sky Patrol arcade shooter"></canvas><div class="help">Move with A/D or arrow keys · Hold Space to fire · Touch and drag to steer</div>${OPEN_SCRIPT}
                (()=>{const canvas=document.getElementById('field'),ctx=canvas.getContext('2d');let width=0,height=0,scale=1,score=0,ended=false,shipX=.5,lastShot=0,lastSpawn=0,lastFrame=0;const keys=new Set(),shots=[],targets=[],stars=[];
                function resize(){scale=Math.min(window.devicePixelRatio||1,2);width=innerWidth;height=innerHeight;canvas.width=Math.floor(width*scale);canvas.height=Math.floor(height*scale);ctx.setTransform(scale,0,0,scale,0,0);stars.length=0;for(let index=0;index<70;index++)stars.push({x:Math.random()*width,y:Math.random()*height,size:Math.random()*1.8+.4,speed:Math.random()*24+12})}window.addEventListener('resize',resize);resize();
                function report(){parent.postMessage({type:'oddzone:score',score},'*')}function finish(){if(ended)return;ended=true;parent.postMessage({type:'oddzone:game-complete',score},'*')}
                // The arena posts oddzone:start on load and for every "Play Again":
                // the run must reset to 0 so the header follows the new run.
                window.addEventListener('message',event=>{if(event.source!==parent)return;if(!event.data||typeof event.data!=='object')return;if(event.data.type==='oddzone:end'){finish();return}if(event.data.type==='oddzone:start'){ended=false;score=0;targets.length=0;shots.length=0;lastFrame=performance.now();report();requestAnimationFrame(draw)}});window.addEventListener('keydown',event=>{keys.add(event.code);if(['ArrowLeft','ArrowRight','Space'].includes(event.code))event.preventDefault()});window.addEventListener('keyup',event=>keys.delete(event.code));
                canvas.addEventListener('pointerdown',event=>{shipX=Math.max(.05,Math.min(.95,event.clientX/width));keys.add('Space')});canvas.addEventListener('pointermove',event=>{if(event.buttons)shipX=Math.max(.05,Math.min(.95,event.clientX/width))});window.addEventListener('pointerup',()=>keys.delete('Space'));
                function draw(now){if(ended)return;const delta=Math.min((now-lastFrame)/1000,.04);lastFrame=now;ctx.clearRect(0,0,width,height);ctx.fillStyle='#07111b';ctx.fillRect(0,0,width,height);ctx.fillStyle='#b8e8ff';for(const star of stars){star.y=(star.y+star.speed*delta)%height;ctx.globalAlpha=.25+star.size/3;ctx.fillRect(star.x,star.y,star.size,star.size)}ctx.globalAlpha=1;
                if(keys.has('ArrowLeft')||keys.has('KeyA'))shipX=Math.max(.05,shipX-260*delta/width);if(keys.has('ArrowRight')||keys.has('KeyD'))shipX=Math.min(.95,shipX+260*delta/width);
                if(now-lastSpawn>650){lastSpawn=now;targets.push({x:Math.random()*(width-44)+22,y:-28,r:13+Math.random()*9,speed:100+Math.random()*75})}if(keys.has('Space')&&now-lastShot>190){lastShot=now;shots.push({x:shipX*width,y:height-76})}
                ctx.fillStyle='#65f2c2';ctx.beginPath();ctx.moveTo(shipX*width,height-90);ctx.lineTo(shipX*width-18,height-54);ctx.lineTo(shipX*width+18,height-54);ctx.closePath();ctx.fill();ctx.fillStyle='#d4fff1';ctx.fillRect(shipX*width-2,height-56,4,10);
                ctx.fillStyle='#8de7ff';for(let index=shots.length-1;index>=0;index--){const shot=shots[index];shot.y-=430*delta;ctx.fillRect(shot.x-2,shot.y-9,4,12);if(shot.y<-12)shots.splice(index,1)}
                for(let index=targets.length-1;index>=0;index--){const target=targets[index];target.y+=target.speed*delta;ctx.fillStyle='#ff8b72';ctx.beginPath();ctx.arc(target.x,target.y,target.r,0,Math.PI*2);ctx.fill();ctx.fillStyle='#ffd1a8';ctx.beginPath();ctx.arc(target.x-target.r*.25,target.y-target.r*.25,target.r*.25,0,Math.PI*2);ctx.fill();
                for(let shotIndex=shots.length-1;shotIndex>=0;shotIndex--){const shot=shots[shotIndex];if(Math.hypot(target.x-shot.x,target.y-shot.y)<target.r+5){targets.splice(index,1);shots.splice(shotIndex,1);score+=10;report();break}}if(targets[index]&&target.y>height+24)targets.splice(index,1)}requestAnimationFrame(draw)}window.__oddzoneReadScore=()=>score;window.__oddzoneStart=()=>{ended=false;score=0;report();lastFrame=performance.now();requestAnimationFrame(draw)};window.__oddzoneEnd=finish;window.__oddzoneIsOver=()=>ended;requestAnimationFrame(draw)})();
                <\/script></body></html>`;
        }

        function requestCashMatch(stake) {
            // Deprecated — stake flow now handled by startStakeChallenge()
            console.warn('requestCashMatch is deprecated. Use startStakeChallenge().');
        }

        function launchMatchmaking(title, url, stake) {
            requestCashMatch(stake);
        }

        function cancelMatchmaking() {
            clearTimeout(window.matchTimeout);
            document.getElementById('matchmaking-modal').classList.add('hidden');
        }

        function handleArenaCloseClick() {
            if (activeTimedMatch && activeTimedMatch.mode === 'stake') {
                if (!isGamePaused) toggleInGamePause();
                const scoreEl = document.getElementById('stake-exit-score');
                const curScore = readActiveGameScore();
                if (scoreEl) scoreEl.textContent = Number(curScore).toLocaleString();
                document.getElementById('stake-exit-confirm-modal')?.classList.remove('hidden');
            } else {
                // A free or practice run that is still going has a score worth
                // keeping: close via the banked result, not by silently
                // throwing the run away.
                if (activeTimedMatch && !activeTimedMatch.completed && !activeTimedMatch.ending
                    && (activeTimedMatch.mode === 'free' || activeTimedMatch.mode === 'practice')) {
                    endTimedMatch();
                    return;
                }
                closeGameArena();
            }
        }

        // The X inside a game ends the run; the player must always be able to
        // reach the lobby from it, whoever posted it.
        window.handleArenaCloseClick = handleArenaCloseClick;

        function closeStakeExitConfirm() {
            document.getElementById('stake-exit-confirm-modal')?.classList.add('hidden');
            if (isGamePaused) toggleInGamePause();
        }

        function confirmSubmitStakeScore() {
            document.getElementById('stake-exit-confirm-modal')?.classList.add('hidden');
            if (isGamePaused) isGamePaused = false;
            endTimedMatch();
        }

        function goToHomeFromMatchmaking() {
            closeMatchmakingModal();
            switchTab('home');
            renderActiveChallenges();
        }

        function showGameLoadError(game, detail) {
            hideArenaLoading();
            const overlay = document.getElementById('arena-tap-to-start-overlay');
            if (overlay) overlay.classList.add('hidden');
            console.error(`[OddZone] Failed to load game file for "${game?.id}"`, detail || '');
            const reason = detail ? `\n\n${detail}` : '';
            alert(`"${game?.title || 'This game'}" could not be loaded.${reason}\n\nPlease pull to refresh; if it keeps failing the game has not been published yet.`);
            closeGameArena();
        }

        function closeGameArena() {
            gameLaunchToken++;
            clearInterval(matchTimerInterval);
            clearTimeout(matchFinishFallback);
            activeTimedMatch = null;
            pendingTimedMatchMode = null;
            isGamePaused = false;
            // The arena is gone: the banner (and its countdown) belongs to the
            // lobby, not to a table the player has left.
            stopPoolTurnCountdown();
            document.getElementById('arena-pause-overlay')?.classList.add('hidden');
            document.getElementById('stake-exit-confirm-modal')?.classList.add('hidden');
            hideRunResultOverlay();
            const pauseIcon = document.getElementById('arena-pause-icon');
            if (pauseIcon) pauseIcon.className = 'fa-solid fa-pause text-xs';
            document.getElementById('game-scoreboard').classList.add('hidden');
            document.getElementById('game-arena-modal').classList.add('hidden');
            document.getElementById('game-iframe').src = '';
            document.getElementById('game-iframe').classList.remove('hidden');
            document.getElementById('oddzone-game-frame').onload = null;
            document.getElementById('oddzone-game-frame').onerror = null;
            document.getElementById('oddzone-game-frame').srcdoc = '';
            document.getElementById('oddzone-game-frame').src = '';
            document.getElementById('oddzone-game-frame').classList.add('hidden');
            document.getElementById('external-game-container').classList.remove('hidden');
            // Hide the matchmaking modal as well: leaving the arena from the
            // TURN SAVED screen must land on the LOBBY, not on a modal that is
            // still sitting underneath the hidden arena. The caller reopens it
            // when there is match status worth showing.
            document.getElementById('matchmaking-modal')?.classList.add('hidden');
        }

        // "Back to Lobby" from inside a game. The postMessage handler in this
        // file is the normal path; this helper is the belt-and-braces version
        // used when the frame is torn down before the message is dispatched.
        function exitArenaToLobby() {
            closeGameArena();
            try {
                switchTab('home');
            } catch (error) {
                console.warn('[OddZone] could not switch to the lobby tab:', error);
            }
        }

        async function logoutUser() {
            closeSettingsModal();
            document.getElementById('kyc-modal')?.classList.add('hidden');
            localStorage.removeItem(STORAGE_KEYS.currentUser);
            // Never carry one account's reminder snoozes into the next sign-in.
            resetDuelReminderSnoozes('');
            const client = getSupabaseAuthClient();
            if (client) {
                try { await client.auth.signOut(); } catch (error) { /* stay on auth screen */ }
            }
            showAuthScreen();
            setAuthStatus('You are signed out.');
        }

        window.addEventListener('message', (event) => {
            if (!event.data || typeof event.data !== 'object') return;
            const gameFrame = document.getElementById('oddzone-game-frame');
            // Only a frame we started may drive the arena. `event.source` is
            // matched against BOTH the module frame and the external-game
            // iframe, because a re-launch swaps which one is on screen and a
            // message from the previous one is still a genuine result.
            const extFrame = document.getElementById('game-iframe');
            const fromModule = !!gameFrame?.contentWindow && event.source === gameFrame.contentWindow;
            const fromExternal = !!extFrame?.contentWindow && event.source === extFrame.contentWindow;
            if (!fromModule && !fromExternal) return;

        if (event.data.type === 'oddzone:pool-check-status') {
                clearInterval(matchTimerInterval);
                clearTimeout(matchFinishFallback);
                activeTimedMatch = null;
                const requestedId = String(event.data.challengeId || poolStatusChallengeId || '');
                closeGameArena();
                const modal = document.getElementById('matchmaking-modal');
                if (modal) modal.classList.remove('hidden');
                document.getElementById('matchmaking-done-btn')?.classList.remove('hidden');
                const checkBtn = document.getElementById('matchmaking-check-pool-btn');
                if (checkBtn) {
                    checkBtn.classList.remove('hidden');
                    checkBtn.disabled = true;
                    checkBtn.textContent = 'Checking…';
                }
                showPoolLobbyStatus('Checking match status…', 'Looking up your saved 8-Ball table…', requestedId);
                Promise.resolve(checkPoolStatusNow(requestedId))
                    .catch(error => {
                        console.error('[OddZone] pool status check failed:', error);
                        setStakeErr(error?.message || 'Could not check the match status. Tap Check Game Status to retry.');
                    })
                    .finally(() => {
                        const btn = document.getElementById('matchmaking-check-pool-btn');
                        if (btn) {
                            btn.disabled = false;
                            btn.textContent = 'Check Game Status';
                            btn.classList.toggle('hidden', !poolStatusChallengeId);
                        }
                    });
                return;
            }

            if (event.data.type === 'oddzone:pool-turn-saved') {
                clearInterval(matchTimerInterval);
                clearTimeout(matchFinishFallback);
                activeTimedMatch = null;
                pendingTimedMatchMode = null;
                document.getElementById('game-scoreboard')?.classList.add('hidden');
                document.getElementById('arena-mode-badge').textContent = 'Turn saved · return when notified';
                return;
            }

            if (event.data.type === 'oddzone:pool-turn-sent'
                || event.data.type === 'oddzone:pool-turn-waiting'
                || event.data.type === 'oddzone:pool-match-complete') {
                clearInterval(matchTimerInterval);
                clearTimeout(matchFinishFallback);
                activeTimedMatch = null;
                // A finished match keeps the table (and its win/lose board) on
                // screen; only the "turn sent / waiting" screens hand control
                // back to the lobby.
                const matchFinished = event.data.type === 'oddzone:pool-match-complete';
                if (matchFinished) {
                    // Stay on the table: the module's own win/lose screen is the
                    // result board, and it must not be covered by the lobby.
                    document.getElementById('matchmaking-modal')?.classList.add('hidden');
                    return;
                }
                closeGameArena();
                const modal = document.getElementById('matchmaking-modal');
                if (modal) modal.classList.remove('hidden');
                showSearchBar(false);
                hideOpponentCard();
                document.getElementById('matchmaking-cancel-btn')?.classList.add('hidden');
                document.getElementById('matchmaking-play-more-btn')?.classList.add('hidden');
                document.getElementById('matchmaking-done-btn')?.classList.remove('hidden');
                document.getElementById('matchmaking-home-btn')?.classList.remove('hidden');
                if (event.data.type === 'oddzone:pool-turn-sent') {
                    showPoolLobbyStatus(
                        event.data.paired
                            ? `Paired with ${event.data.opponentName || 'Opponent'} — Waiting for their turn`
                            : 'Turn Sent! Searching for opponent...',
                        event.data.paired
                            ? 'Your turn is saved. Check Game Status or return to the lobby.'
                            : 'Your turn is saved. You can return to the lobby and check the match status later.',
                        event.data.challengeId
                    );
                } else if (event.data.type === 'oddzone:pool-turn-waiting') {
                    showPoolLobbyStatus(
                        event.data.matchDecided
                            ? 'Result Waiting for Rival'
                            : event.data.waitingForOpponent ? 'Searching for Opponent' : 'Waiting for Rival',
                        event.data.matchDecided
                            ? 'Your 8-ball result is saved. The match will settle when a rival accepts the challenge.'
                            : event.data.waitingForOpponent
                            ? 'Your turn is saved. Check back later from My Games.'
                            : 'Your pool table is saved. You will be notified when your next turn is ready.',
                        event.data.challengeId
                    );
                } else {
                    const winnerId = String(event.data.winnerId || event.data.winner || '');
                    const won = activeUser?.id && winnerId && winnerId !== 'Player_One' && winnerId !== 'Player_Two'
                        ? winnerId === String(activeUser.id)
                        : Number(event.data.winnerSeat) === Number(event.data.seat);
                    // The pool table's OWN win/lose board is already on screen
                    // inside the module and is the result the player should see:
                    // just label the header and refresh the challenge list.
                    const badge = document.getElementById('arena-mode-badge');
                    if (badge) badge.innerText = won ? 'Match won · result settled' : 'Match finished · result settled';
                    renderActiveChallenges();
                    // Keep the settled challenge so the result can be reopened.
                    poolStatusChallengeId = event.data.challengeId ? String(event.data.challengeId) : poolStatusChallengeId;
                }
                return;
            }

            if (event.data.type === 'oddzone:close') {
                exitArenaToLobby();
                return;
            }
            if (!activeTimedMatch) {
                const lateType = String(event.data.type || '');
                const looksLikeEnd = lateType === 'oddzone:game-complete'
                    || lateType === 'oddzone:game-over'
                    || lateType === 'oddzone:gameover'
                    || lateType === 'gameOver';
                // A result that arrives AFTER the arena already finalised the
                // run (the message was queued behind oddzone:end()) must not
                // reopen or overwrite anything -- but it also must not be
                // silently dropped when nothing was recorded at all.
                if (looksLikeEnd) {
                    console.warn('[OddZone] late game result ignored (run already finalised):', event.data.score);
                }
                return;
            }

            const reportedScore = event.data.score;
            // A module may report its score as a NUMBER, as numeric text, or not
            // at all (e.g. a plain "game over"). A lost run must still bank and
            // submit the score that was earned, so accept every numeric form.
            const numericScore = typeof reportedScore === 'number'
                ? reportedScore
                : (typeof reportedScore === 'string' && reportedScore.trim() !== '' ? Number(reportedScore) : Number.NaN);
            const hasReportedScore = Number.isFinite(numericScore) && numericScore >= 0;
            const validScore = hasReportedScore ? Math.floor(numericScore) : 0;
            const isValidScore = hasReportedScore;
            if (event.data.type === 'oddzone:score') {
                if (!isValidScore) return;
                // Do NOT touch the boot guard here. A live score report is a
                // score, not proof the run has (re)started: flipping the guard
                // mid-boot banked the PREVIOUS rack's total as this run's, and
                // a module that reports 0 at the start kept it disabled.
                if (validScore <= lastReportedScore) {
                    // A module that restarted its own counter (new run, or a
                    // retry after death) drops to a lower number. Reset only
                    // the module's counter baseline; keep the match's banked
                    // high-water score so a restart cannot erase earned points.
                    if (validScore < lastReportedScore) {
                        lastReportedScore = validScore;
                        activeGameScore = bankedGameScore;
                        updateScoreboard(activeGameScore);
                    }
                    return;
                }
                lastReportedScore = validScore;
                if (validScore > bankedGameScore) bankedGameScore = validScore;
                activeGameScore = bankedGameScore;
                updateScoreboard(activeGameScore);
            } else if (event.data.type === 'oddzone:match-waiting') {
                // The game opened with a matchId but the rival has not arrived.
                // If a clock was already started (Tap-to-Start fired first),
                // park it back at full time until presence confirms the pair.
                holdMatchWhileWaiting();
            } else if (event.data.type === 'oddzone:match-ready') {
                // The game's presence channel confirmed both players are in the
                // room and the waiting overlay is gone. This is the only thing
                // that starts the clock for a held live duel.
                if (activeTimedMatch && activeTimedMatch.held) {
                    pendingLaunchInfo = null;
                    releaseHeldMatch();
                }
            } else if (event.data.type === 'oddzone:run-started') {
                // The module restarted its own rack: past this point its live
                // counter is the current run and safe to bank.
                preRunScoreIgnored = true;
                // 8-Ball: the player took their first shot, so the one minute
                // starts now. Sent by the module in addition to first-shot.
                if (activeTimedMatch && activeTimedMatch.gameId === '8ball') releasePoolRunClock();
            } else if (event.data.type === 'oddzone:pool-shot-clock') {
                if (activeTimedMatch && activeTimedMatch.gameId === '8ball') releasePoolRunClock();
            } else if (event.data.type === 'oddzone:first-shot') {
                // The module is playing a real rack now: bank its counter.
                preRunScoreIgnored = true;
                // Async Take Turns: there is no opponent presence to wait for --
                // the rack is already being played -- so the player's own first
                // shot is what unholds the clock. Without this the 2-minute
                // timer sat frozen at 02:00 for the whole match.
                if (activeTimedMatch && activeTimedMatch.held) {
                    if (activeTimedMatch.gameId === '8ball') {
                        releasePoolRunClock();
                    } else {
                        pendingLaunchInfo = null;
                        releaseHeldMatch();
                        const badge = document.getElementById('arena-mode-badge');
                        if (badge) badge.innerText = activeTimedMatch.pairMatchId
                            ? '1v1 Stake Duel · Your run'
                            : 'Take Turns · Match in progress';
                    }
                }
            } else if (event.data.type === 'oddzone:game-complete'
                || event.data.type === 'oddzone:game-over'
                || event.data.type === 'oddzone:gameover'
                || event.data.type === 'gameOver') {
                // A loss/crash/time-up is a real result: take the score the game
                // or the live counter reports, bank it, then save/submit it.
                preRunScoreIgnored = true;
                if (isValidScore && validScore > bankedGameScore) {
                    bankedGameScore = validScore;
                }
                const liveScore = readActiveGameScore();
                if (liveScore > bankedGameScore) bankedGameScore = liveScore;
                lastReportedScore = Math.max(lastReportedScore, bankedGameScore);
                activeGameScore = bankedGameScore;
                // A death mid-run banks the score and restarts the game; it does
                // not end the 2-minute match. Stake duels still end here.
                handleGameOverInsideRun();
            }
        });

        renderGameCards();
        renderLocalScores();
        renderRemoteScores();
        renderLocalScoreLeaderboard();
        renderProfileStats();
        updateKycUI();
        if (typeof window.loadPendingBets === 'function') {
            window.loadPendingBets();
        }
        // ── SETTINGS MODAL ────────────────────────────────────────────────────

        let isGamePaused = false;
        let pauseStartedAt = 0;
        let isGameMuted = localStorage.getItem('oddzone-game-sound') === 'off';

        function toggleInGameSound() {
            isGameMuted = !isGameMuted;
            localStorage.setItem('oddzone-game-sound', isGameMuted ? 'off' : 'on');
            updateSoundUI();
            applyIframeSoundMute(isGameMuted);
        }

        function updateSoundUI() {
            const isMuted = localStorage.getItem('oddzone-game-sound') === 'off';
            const arenaIcon = document.getElementById('arena-sound-icon');
            const overlayIcon = document.getElementById('pause-overlay-sound-icon');
            const overlayText = document.getElementById('pause-overlay-sound-text');
            const settingsBadge = document.getElementById('settings-sound-status-badge');
            const settingsIcon = document.getElementById('settings-sound-icon');
            const settingsText = document.getElementById('settings-sound-btn-text');

            if (arenaIcon) {
                arenaIcon.className = isMuted ? 'fa-solid fa-volume-xmark text-xs text-rose-400' : 'fa-solid fa-volume-high text-xs text-slate-300';
            }
            if (overlayIcon) {
                overlayIcon.className = isMuted ? 'fa-solid fa-volume-xmark text-rose-400' : 'fa-solid fa-volume-high text-emerald-400';
            }
            if (overlayText) {
                overlayText.textContent = isMuted ? 'Game Sound: OFF (Muted)' : 'Game Sound: ON';
            }
            if (settingsBadge) {
                settingsBadge.textContent = isMuted ? 'OFF' : 'ON';
                settingsBadge.className = isMuted ? 'text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-400' : 'text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-cyan-400/15 text-cyan-300';
            }
            if (settingsIcon) {
                settingsIcon.className = isMuted ? 'fa-solid fa-volume-xmark text-rose-400' : 'fa-solid fa-volume-high text-cyan-400';
            }
            if (settingsText) {
                settingsText.textContent = isMuted ? 'Sound Effects: Muted' : 'Sound Effects: Enabled';
            }
        }

        function applyIframeSoundMute(muted) {
            const frames = [document.getElementById('oddzone-game-frame'), document.getElementById('game-iframe')];
            frames.forEach(frame => {
                if (!frame) return;
                try {
                    frame.contentWindow?.postMessage({ type: 'oddzone:mute', muted }, '*');
                    frame.contentWindow?.postMessage({ type: 'mute', value: muted }, '*');
                } catch(e) {}
                try {
                    const doc = frame.contentDocument || frame.contentWindow?.document;
                    if (doc) {
                        doc.querySelectorAll('audio, video').forEach(el => { el.muted = muted; });
                    }
                } catch(e) {}
            });
        }

        function toggleSettingsSound() {
            toggleInGameSound();
        }

        function toggleInGamePause() {
            isGamePaused = !isGamePaused;
            const overlay = document.getElementById('arena-pause-overlay');
            const pauseIcon = document.getElementById('arena-pause-icon');

            if (isGamePaused) {
                pauseStartedAt = performance.now();
                if (overlay) overlay.classList.remove('hidden');
                if (pauseIcon) pauseIcon.className = 'fa-solid fa-play text-xs text-amber-400';
                try {
                    const frame = document.getElementById('oddzone-game-frame') || document.getElementById('game-iframe');
                    frame?.contentWindow?.postMessage({ type: 'oddzone:pause' }, '*');
                } catch(e) {}
            } else {
                if (activeTimedMatch && pauseStartedAt > 0) {
                    const pausedDuration = performance.now() - pauseStartedAt;
                    activeTimedMatch.deadline += pausedDuration;
                }
                pauseStartedAt = 0;
                if (overlay) overlay.classList.add('hidden');
                if (pauseIcon) pauseIcon.className = 'fa-solid fa-pause text-xs text-slate-300';
                try {
                    const frame = document.getElementById('oddzone-game-frame') || document.getElementById('game-iframe');
                    frame?.contentWindow?.postMessage({ type: 'oddzone:resume' }, '*');
                } catch(e) {}
            }
        }

        function toggleSettingsNotifications() {
            const current = localStorage.getItem('oddzone-notifications') || 'on';
            const next = current === 'on' ? 'off' : 'on';
            localStorage.setItem('oddzone-notifications', next);
            updateNotificationUI();
        }

        function updateNotificationUI() {
            const isEnabled = (localStorage.getItem('oddzone-notifications') || 'on') === 'on';
            const badge = document.getElementById('settings-notif-status-badge');
            const icon = document.getElementById('settings-notif-icon');
            const text = document.getElementById('settings-notif-btn-text');
            if (badge) {
                badge.textContent = isEnabled ? 'ENABLED' : 'MUTED';
                badge.className = isEnabled ? 'text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-400/15 text-emerald-300' : 'text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-slate-500/15 text-slate-400';
            }
            if (icon) {
                icon.className = isEnabled ? 'fa-solid fa-bell text-fuchsia-400' : 'fa-solid fa-bell-slash text-slate-400';
            }
            if (text) {
                text.textContent = isEnabled ? 'Match Alerts: Enabled' : 'Match Alerts: Muted';
            }
        }

        function openAboutModal() { document.getElementById('about-modal')?.classList.remove('hidden'); }
        function closeAboutModal() { document.getElementById('about-modal')?.classList.add('hidden'); }

        function openPrivacyModal() { document.getElementById('privacy-modal')?.classList.remove('hidden'); }
        function closePrivacyModal() { document.getElementById('privacy-modal')?.classList.add('hidden'); }

        function openTermsModal() { document.getElementById('terms-modal')?.classList.remove('hidden'); }
        function closeTermsModal() { document.getElementById('terms-modal')?.classList.add('hidden'); }

        function openDeleteAccountModal() { document.getElementById('delete-account-modal')?.classList.remove('hidden'); }
        function closeDeleteAccountModal() { document.getElementById('delete-account-modal')?.classList.add('hidden'); }

        async function confirmDeleteAccount() {
            closeDeleteAccountModal();
            closeSettingsModal();
            const client = getSupabaseAuthClient();
            if (client && activeUser.id) {
                try {
                    await client.from('profiles').delete().eq('id', activeUser.id);
                } catch(e) {}
                try {
                    await client.auth.signOut();
                } catch(e) {}
            }
            const keysToRemove = [
                STORAGE_KEYS.currentUser,
                STORAGE_KEYS.walletBalance,
                STORAGE_KEYS.withdrawals,
                STORAGE_KEYS.transactions,
                'oddzone-practice-scores',
                'oddzone-theme',
                'oddzone-game-sound',
                'oddzone-notifications'
            ];
            keysToRemove.forEach(k => localStorage.removeItem(k));
            showAuthScreen();
            setAuthStatus('Your account and local data have been permanently deleted.');
        }

        // Settings is a primary tab, not an overlay. `openSettingsModal()` is
        // kept as the name every existing caller uses, but it now navigates to
        // the tab so the bottom navigation stays visible and usable.
        function openSettingsModal() {
            closeGameOptions?.();
            switchTab('settings');
        }

        // Fill the Settings tab with the values that must be current at the
        // moment it is opened (username, theme, sound, KYC, notifications).
        function refreshSettingsTab() {
            const input = document.getElementById('settings-username-input');
            if (input) input.value = activeUser?.name || '';
            const msg = document.getElementById('settings-username-msg');
            if (msg) msg.textContent = '';
            const currentTheme = localStorage.getItem('oddzone-theme') || 'dark';
            updateThemeButtons(currentTheme);
            updateSoundUI();
            updateNotificationUI();
            updateKycUI();
        }

        // Leaving Settings simply goes back to Home: there is no back arrow to
        // press and nothing to dismiss, because the tab was never a modal.
        function closeSettingsModal() {
            // A legacy `settings-modal` element may still exist from a cached
            // build; hide it if it does, then land on Home.
            document.getElementById('settings-modal')?.classList.add('hidden');
            if (!document.getElementById('view-settings')?.classList.contains('hidden')) {
                switchTab('home');
            }
        }

        async function saveSettingsUsername() {
            const input = document.getElementById('settings-username-input');
            const msgEl = document.getElementById('settings-username-msg');
            function setMsg(text, isErr) {
                if (msgEl) { msgEl.textContent = text; msgEl.style.color = isErr ? '#f87171' : '#86efac'; }
            }
            const newName = (input?.value || '').trim();
            if (!newName || newName.length < 3) { setMsg('Username must be at least 3 characters.', true); return; }
            if (newName.length > 20) { setMsg('Username must be 20 characters or less.', true); return; }
            if (!/^[a-zA-Z0-9_.\-]+$/.test(newName)) { setMsg('Only letters, numbers, _, . and - are allowed.', true); return; }
            activeUser.name = newName;
            saveCurrentUserSession(activeUser);
            const users = readUsers();
            const idx = users.findIndex(u => u.email.toLowerCase() === activeUser.email.toLowerCase());
            if (idx >= 0) { users[idx].name = newName; writeUsers(users); }
            const client = getSupabaseAuthClient();
            if (client && activeUser.id) {
                try { await client.from('profiles').update({ username: newName }).eq('id', activeUser.id); }
                catch (e) { console.warn('Username update (Supabase):', e); }
            }
            [document.getElementById('greeting-username'), document.getElementById('nav-greeting-name'), document.getElementById('profile-name')]
                .forEach(el => { if (el) el.textContent = newName; });
            const initials = newName.substring(0, 2).toUpperCase();
            ['user-avatar-initial', 'profile-initial'].forEach(id => { const el = document.getElementById(id); if (el) el.textContent = initials; });
            const friendNameEl = document.getElementById('friend-invite-name');
            if (friendNameEl) friendNameEl.textContent = `${newName}'s invite link`;
            setMsg(`Username updated to "${newName}"!`, false);
        }

        function setAppTheme(theme) {
            if (!['dark', 'light'].includes(theme)) return;
            localStorage.setItem('oddzone-theme', theme);
            applyTheme(theme);
            updateThemeButtons(theme);
        }

        function applyTheme(theme) {
            let themeStyle = document.getElementById('oddzone-theme-style');
            document.documentElement.dataset.theme = theme;
            if (theme === 'light') {
                if (!themeStyle) {
                    themeStyle = document.createElement('style');
                    themeStyle.id = 'oddzone-theme-style';
                    document.head.appendChild(themeStyle);
                }
                themeStyle.textContent = `
                    body { background-color: #f0f0f6 !important; color: #111827 !important; }
                    #app-container { background: #ffffff !important; }
                    .app-panel { background: #f5f5fb !important; border-color: rgba(0,0,0,0.08) !important; }
                    .app-row { background: #ebebf2 !important; border-color: rgba(0,0,0,0.07) !important; }
                    #top-nav-bar, #bottom-nav { background: rgba(255,255,255,0.97) !important; border-color: rgba(0,0,0,0.08) !important; }
                    .auth-input { background: #f3f3f9 !important; border-color: rgba(0,0,0,0.12) !important; color: #111827 !important; }
                    #main-scroll-area { background: #f0f0f6; }
                    .text-slate-300, .text-slate-400, .text-slate-500 { color: #6b7280 !important; }
                    .nav-item { color: #6b7280 !important; }
                    .nav-item.is-active { color: #7c4dff !important; }
                `;
            } else {
                if (!themeStyle) {
                    themeStyle = document.createElement('style');
                    themeStyle.id = 'oddzone-theme-style';
                    document.head.appendChild(themeStyle);
                }
                themeStyle.textContent = `
                    body { background-color: #080b12 !important; color: #f8fafc !important; }
                    #app-container { background: #0a0f18 !important; }
                    #main-scroll-area { background: linear-gradient(180deg, #0d1420, #090d15) !important; }
                    #top-nav-bar, #bottom-nav { background: rgba(11,17,28,0.97) !important; border-color: rgba(148,163,184,0.14) !important; }
                    .app-panel { background: #111827 !important; border-color: rgba(148,163,184,0.16) !important; }
                    .app-row { background: #0e1622 !important; border-color: rgba(148,163,184,0.14) !important; }
                    .bg-darkBg { background-color: #0b111b !important; }
                    .bg-cardBg { background-color: #111827 !important; }
                    .bg-cardHover { background-color: #1f2937 !important; }
                    .auth-input { background: #0d1420 !important; border-color: rgba(148,163,184,0.2) !important; color: #f8fafc !important; }
                    .nav-item { color: #94a3b8 !important; }
                    .nav-item.is-active { color: #67e8f9 !important; }
                `;
            }
            const themeColor = document.querySelector('meta[name="theme-color"]');
            if (themeColor) themeColor.content = theme === 'dark' ? '#0a0f18' : '#f0f0f6';
        }

        function updateThemeButtons(theme) {
            const darkBtn = document.getElementById('theme-dark-btn');
            const lightBtn = document.getElementById('theme-light-btn');
            if (!darkBtn || !lightBtn) return;
            if (theme === 'light') {
                darkBtn.className = 'rounded-xl border border-slate-300 bg-slate-100 py-2.5 text-xs font-semibold text-slate-600 transition';
                lightBtn.className = 'rounded-xl border border-amber-400 bg-amber-400/20 py-2.5 text-xs font-bold text-amber-600 transition';
            } else {
                darkBtn.className = 'rounded-xl border border-cyan-400 bg-cyan-400/15 py-2.5 text-xs font-bold text-cyan-200 transition';
                lightBtn.className = 'rounded-xl border border-slate-600 bg-slate-800 py-2.5 text-xs font-semibold text-slate-300 transition';
            }
        }

        // ── NOTIFICATIONS CENTER ─────────────────────────────────────────────
        const DEFAULT_NOTIFICATIONS = [
            { id: 'notif-1', title: 'Welcome to OddZone Arena!', desc: 'Practice games for free or stake real Naira in 1v1 skill duels.', time: 'Just now', icon: 'fa-trophy', tone: 'text-amber-400 bg-amber-400/20', read: false },
            { id: 'notif-2', title: 'Bank Account Verification', desc: 'Verify your BVN against your linked Nigerian bank account to unlock withdrawals.', time: '1h ago', icon: 'fa-shield-halved', tone: 'text-emerald-400 bg-emerald-400/20', read: false },
            { id: 'notif-3', title: '1v1 Custom Challenge Links', desc: 'Create custom duel links, send to friends on WhatsApp or Telegram, and battle!', time: 'Today', icon: 'fa-swords', tone: 'text-cyan-400 bg-cyan-400/20', read: false }
        ];
        let remoteDuelNotifications = [];

        function getStoredNotifications() {
            try {
                const stored = JSON.parse(localStorage.getItem('oddzone-user-notifications') || 'null');
                if (Array.isArray(stored) && stored.length) {
                    const seen = new Set();
                    const unique = stored.filter(notification => {
                        const key = notification.eventKey
                            || (notification.title === 'Match settled'
                                ? `${notification.title}:${notification.body || notification.desc || ''}`
                                : notification.id);
                        if (!key || seen.has(key)) return false;
                        seen.add(key);
                        return true;
                    });
                    if (unique.length !== stored.length) {
                        localStorage.setItem('oddzone-user-notifications', JSON.stringify(unique));
                    }
                    return unique;
                }
            } catch (e) {}
            return DEFAULT_NOTIFICATIONS;
        }

        function saveStoredNotifications(notifs) {
            localStorage.setItem('oddzone-user-notifications', JSON.stringify(notifs));
        }

        function openNotificationsModal() {
            const modal = document.getElementById('notifications-modal');
            if (modal) modal.classList.remove('hidden');
            renderNotifications();
            const status = document.getElementById('notifications-sync-status');
            if (status) status.textContent = '';
            loadDuelNotifications().catch(error => {
                console.error('Could not load duel notifications:', error);
                const status = document.getElementById('notifications-sync-status');
                if (status) status.textContent = error?.message || 'Could not load your latest challenge notifications.';
            });
        }

        function closeNotificationsModal() {
            document.getElementById('notifications-modal')?.classList.add('hidden');
        }

        async function openDuelFromNotification(challengeId, isPoolTurn = false) {
            if (!activeUser?.id || activeUser.isGuest) {
                const status = document.getElementById('notifications-sync-status');
                if (status) status.textContent = 'Sign in to open this challenge.';
                return;
            }
            if (isPoolTurn) {
                closeNotificationsModal();
                openPoolMatchById(challengeId);
                return;
            }
            const client = getSupabaseAuthClient();
            if (!client) {
                const status = document.getElementById('notifications-sync-status');
                if (status) status.textContent = 'The challenge service is unavailable.';
                return;
            }
            try {
                const { data, error } = await client
                    .from('stake_challenges')
                    .select('*')
                    .eq('id', challengeId)
                    .eq('user_id', activeUser.id)
                    .maybeSingle();
                if (error) throw error;
                if (!data) throw new Error('This challenge is no longer available.');
                closeNotificationsModal();
                if (data.game_id === '8ball'
                    && ['playing', 'queued'].includes(String(data.status || '').toLowerCase())
                    && !data.score_submitted_at && !data.settled_at) {
                    selectedGameId = '8ball';
                    selectedGameTitle = '8-Ball Pool';
                    await openPoolMatchmaking(String(challengeId));
                    return;
                }
                await showMatchResultFromStr(btoa(encodeURIComponent(JSON.stringify(data))));
            } catch (error) {
                const status = document.getElementById('notifications-sync-status');
                if (status) status.textContent = error?.message || 'Could not open this challenge.';
            }
        }

        let poolTurnNotificationsChannel = null;

        /* ── POOL TURN BANNER: 5-MINUTE COUNTDOWN ──────────────────────────
         *
         * The banner carries a live countdown of the player's own 5-minute
         * turn window (the same window expire_pool_turn_duels() forfeits on).
         * The clock is anchored to the SERVER's turn_started_at, never to when
         * this page happened to open, so a phone that was asleep for four
         * minutes still shows one minute left -- not five.
         *
         * poolTurnStartedAt() is the local fallback for a row that has not been
         * stamped yet; once the server start time is known it always wins.
         */
        const POOL_TURN_LIMIT_MS = 5 * 60 * 1000;
        let poolTurnBaselineByMatch = {};
        let poolTurnCountdownTimer = null;
        let poolTurnToastDeadlineAt = 0;
        // One auto-hide timer for the banner, owned in exactly one place. It is
        // re-armed (never stacked) every time the banner is raised, so a raise
        // can no longer queue a second hide that fires after the banner was
        // dismissed or re-shown for the next turn.
        let poolTurnAutoHideTimer = null;
        function armPoolTurnAutoHide(toast, ms = 5000) {
            clearTimeout(poolTurnAutoHideTimer);
            poolTurnAutoHideTimer = null;
            if (toast) toast.dataset.timer = '0';
            poolTurnAutoHideTimer = setTimeout(() => {
                poolTurnAutoHideTimer = null;
                hidePoolTurnToast(toast);
            }, ms);
        }
        function cancelPoolTurnAutoHide(toast) {
            clearTimeout(poolTurnAutoHideTimer);
            poolTurnAutoHideTimer = null;
            if (toast) toast.dataset.timer = '0';
        }

        function poolTurnStartedAt(row) {
            if (!row) return 0;
            const candidates = [row.turn_started_at, row.started_at];
            if (Array.isArray(row.turn_history) && row.turn_history.length) {
                candidates.push(row.turn_history[row.turn_history.length - 1]?.at);
            }
            candidates.push(row.created_at);
            for (const value of candidates) {
                const at = Date.parse(String(value || ''));
                if (Number.isFinite(at)) return at;
            }
            return Date.now();
        }

        // Seconds left on this player's turn window, from the best clock we
        // have. Deadlines in the future mean a new turn: re-anchor.
        function poolTurnSecondsLeft(matchId) {
            const key = String(matchId || '');
            const start = Number(poolTurnBaselineByMatch?.[key] || 0);
            if (!start) return POOL_TURN_LIMIT_MS / 1000;
            return Math.max(0, Math.ceil((start + POOL_TURN_LIMIT_MS - Date.now()) / 1000));
        }

        function formatPoolCountdown(seconds) {
            const safe = Math.max(0, Math.floor(Number(seconds) || 0));
            return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
        }

        // Refresh the baseline from the authoritative row before showing the
        // banner, so the countdown is the server's, not this device's guess.
        async function syncPoolTurnBaseline(matchId) {
            const key = String(matchId || '');
            if (!key) return 0;
            // Do NOT set Date.now() as a fake baseline here.
            // If we have no anchor yet, poolTurnSecondsLeft() already returns
            // the full POOL_TURN_LIMIT_MS as a placeholder -- that is safer
            // than pinning it to the wrong time and showing 0:00 forever.
            const client = getSupabaseAuthClient();
            if (!client || !activeUser?.id || activeUser.isGuest) return poolTurnSecondsLeft(key);
            try {
                let row = null;
                if (/^[0-9a-f-]{36}$/i.test(key)) {
                    // The notification carries OUR challenge id; the shared
                    // match row is found from either seat's id.
                    row = await fetchPoolMatchFresh(client, key);
                } else {
                    row = await fetchPoolMatchBySharedId(client, key);
                }
                if (row) {
                    const started = poolTurnStartedAt(row);
                    // Only accept a start that is not in the future and not
                    // absurdly old (a clock-skewed device would otherwise pin
                    // the banner at 0:00 forever).
                    const age = Date.now() - started;
                    if (age >= -60000 && age <= POOL_TURN_LIMIT_MS + 60000) {
                        poolTurnBaselineByMatch[key] = started;
                        if (row.challenge_id) poolTurnBaselineByMatch[String(row.challenge_id)] = started;
                    }
                }
            } catch (error) {
                console.warn('Could not read the pool turn clock:', error);
            }
            return poolTurnSecondsLeft(key);
        }

        function stopPoolTurnCountdown() {
            clearInterval(poolTurnCountdownTimer);
            poolTurnCountdownTimer = null;
        }

        // Paint (and keep painting) the countdown into the banner.
        function startPoolTurnCountdown() {
            const toast = document.getElementById('pool-turn-toast');
            if (!toast) return;
            const clock = toast.querySelector('.pool-turn-toast-clock');
            if (!clock) return;
            stopPoolTurnCountdown();
            let lastPainted = '';
            const paint = () => {
                // Once the banner has been dismissed there is nothing to tick.
                if (toast.classList.contains('hidden')) { stopPoolTurnCountdown(); return; }
                // Always recalculate from the live baseline; never use a stale
                // cached value — that is what causes the frozen 0:00 display.
                const seconds = poolTurnSecondsLeft(toast.dataset.matchId);
                toast.dataset.turnSeconds = String(seconds);
                const text = formatPoolCountdown(seconds);
                if (text !== lastPainted) { clock.textContent = text; lastPainted = text; }
                clock.style.color = seconds <= 60 ? '#f87171' : seconds <= 120 ? '#fbbf24' : '#a7f3d0';
            };
            paint();
            // Tick every second from the wall clock (not a decrementing
            // counter), so the readout can never drift or stick (e.g. on 5:00).
            poolTurnCountdownTimer = setInterval(paint, 1000);
        }

        // Hide the pool-turn banner immediately, whatever animation is running.
        //
        // The banner is anchored with `left:50%` and centred by its OWN
        // translateX(-50%). Every transform below therefore has to keep that
        // -50% X component and vary ONLY the Y component — otherwise the
        // element jumps sideways the moment a swipe starts. An upward exit is
        // expressed in pixels derived from the banner's measured height, not in
        // a percentage, so it clears the top of the screen regardless of how
        // tall the wrapped text made the card.
        function poolToastBaseTransform() {
            return 'translate3d(0, 0, 0)';
        }

        // Every dismissal -- auto-hide, swipe-up or "Open" -- temporarily
        // snoozes the reminder. A still-pending challenge can return later.
        function hidePoolTurnToast(toast = document.getElementById('pool-turn-toast'), options = {}) {
            if (!toast) return;
            // A swipe/tap dismissal must also kill the auto-hide, or it fires
            // again later on a banner that is already gone.
            cancelPoolTurnAutoHide(toast);
            if (options.remember !== false) {
                const repeatDelay = toast.dataset.reminderKind === 'pool_turn'
                    ? POOL_TURN_REPEAT_MS
                    : DUEL_REMINDER_REPEAT_MS;
                rememberDuelReminderSnooze(toast.dataset.turnKey, repeatDelay);
            }
            swallowNextClick(toast);
            // The countdown belongs to a visible banner; stop ticking it. It is
            // restarted from the SERVER clock the next time this banner is
            // raised, so a dismissed banner can never come back stale.
            stopPoolTurnCountdown();
            // Travel at least its own height plus its top offset, so the card is
            // fully gone rather than peeking back in.
            const height = toast.offsetHeight || 72;
            const topOffset = parseFloat(getComputedStyle(toast).top) || 12;
            const lift = Math.ceil(height + topOffset + 24);
            toast.style.transition = 'transform .24s cubic-bezier(.4,0,1,1), opacity .24s ease-in';
            toast.style.transform = `translate3d(0, -${lift}px, 0)`;
            toast.style.opacity = '0';
            setTimeout(() => {
                toast.classList.add('hidden');
                toast.style.transform = '';
                toast.style.opacity = '';
            }, 250);
        }

        // A dismissal ends with a click event; that click must not also open
        // the turn. Escape hatches: the dataset flag and a short time window.
        function swallowNextClick(toast) {
            toast.dataset.swipeGuard = String(Date.now());
        }
        function isSwipeGuardActive(toast) {
            const at = Number(toast.dataset.swipeGuard || 0);
            return Date.now() - at < 600;
        }

        // The shared notification style. The banner is laid out with LEFT and
        // RIGHT INSETS rather than a calculated width:
        //   - `width: calc(100vw - 24px)` overflowed on iOS, where 100vw can be
        //     wider than the visual viewport — the right edge went off-screen
        //     and "…has finished their turn." was cut off.
        //   - pinning both edges and centring with margin:auto makes the card
        //     exactly as wide as the space between them, on every viewport,
        //     with no transform maths involved.
        // box-sizing/touch-action/text-wrapping are all set here so the card
        // can never clip its own copy behind the button.
        function applyToastStyles(toast) {
            const narrow = window.matchMedia && window.matchMedia('(max-width: 430px)').matches;
            toast.style.cssText = [
                'position:fixed',
                'z-index:120',
                'top:calc(env(safe-area-inset-top, 0px) + 12px)',
                'left:12px',
                'right:12px',
                'width:auto',
                'max-width:420px',
                'margin:0 auto',
                'box-sizing:border-box',
                'transform:translate3d(0,0,0)',
                'padding:12px 14px',
                'border:1px solid rgba(52,211,153,.5)',
                'border-radius:16px',
                'background:#10231f',
                'color:#f8fafc',
                'box-shadow:0 12px 40px rgba(0,0,0,.45)',
                'display:flex',
                'flex-direction:' + (narrow ? 'column' : 'row'),
                'align-items:' + (narrow ? 'stretch' : 'center'),
                'gap:' + (narrow ? '10px' : '12px'),
                'cursor:pointer',
                'overflow:hidden',
                // The banner owns vertical gestures: Safari must not scroll the
                // page (or bounce it) out from under the swipe-up.
                'touch-action:pan-x',
                '-webkit-touch-callout:none',
                '-webkit-user-select:none',
                'user-select:none',
                '-webkit-tap-highlight-color:transparent',
                'will-change:transform,opacity',
                'transition:transform .2s ease-out, opacity .2s ease-out'
            ].join(';');
            const text = toast.querySelector('.pool-turn-toast-text');
            if (text) {
                text.style.cssText = 'flex:1 1 auto;min-width:0;font-size:12px;font-weight:800;line-height:1.4;overflow-wrap:anywhere;word-break:break-word;white-space:normal;padding-right:' + (narrow ? '0' : '2px');
            }
            const button = toast.querySelector('.pool-turn-toast-btn');
            if (button) {
                button.style.cssText = 'border:0;border-radius:10px;padding:11px 13px;background:#34d399;color:#06251b;font-size:11px;font-weight:900;white-space:nowrap;cursor:pointer;touch-action:manipulation;flex:0 0 auto;align-self:' + (narrow ? 'stretch' : 'center');
            }
        }

        /* SNOOZED REMINDER KEYS -- the banner may return while a challenge is
         * still unplayed, but only after its repeat delay.
         *
         * Every path that shows the banner can be re-run by the 20 s poll, a
         * Realtime tick, a tab-visibility refresh or a page reload, and each
         * of them sees the SAME pool_matches row (same turn_number). A turn
         * key is therefore "matchId:turnNumber"; generic challenges use their
         * own stable challenge id. Dismissal suppresses repeats temporarily,
         * while live validation stops reminders once the player has played.
         */
        const DUEL_REMINDER_SNOOZE_STORAGE_KEY = 'oddzone.duelReminderSnoozes.v2';
        const DUEL_REMINDER_OWNER_KEY = 'oddzone.duelReminderOwner.v2';
        const DUEL_REMINDER_VISIBLE_MS = 3 * 60 * 1000;
        const DUEL_REMINDER_REPEAT_MS = 5 * 60 * 1000;
        const POOL_TURN_REPEAT_MS = 60 * 1000;
        let duelReminderSnoozes = new Map();
        let duelReminderSnoozeOwner = '';
        try {
            const stored = JSON.parse(sessionStorage.getItem(DUEL_REMINDER_SNOOZE_STORAGE_KEY) || '[]');
            if (Array.isArray(stored)) {
                duelReminderSnoozes = new Map(stored.filter(entry =>
                    Array.isArray(entry) && entry.length === 2
                    && typeof entry[0] === 'string'
                    && Number.isFinite(Number(entry[1]))
                    && Number(entry[1]) > Date.now()
                ).map(([key, until]) => [key, Number(until)]));
            }
            duelReminderSnoozeOwner = sessionStorage.getItem(DUEL_REMINDER_OWNER_KEY) || '';
        } catch (error) { /* storage unavailable: in-memory set still works */ }

        function rememberDuelReminderSnooze(key, repeatDelayMs) {
            const value = String(key || '');
            if (!value) return;
            duelReminderSnoozes.set(value, Date.now() + repeatDelayMs);
            try {
                const entries = [...duelReminderSnoozes].slice(-200);
                duelReminderSnoozes = new Map(entries);
                sessionStorage.setItem(DUEL_REMINDER_SNOOZE_STORAGE_KEY, JSON.stringify(entries));
                sessionStorage.setItem(DUEL_REMINDER_OWNER_KEY, String(duelReminderSnoozeOwner || ''));
            } catch (error) { /* storage unavailable: in-memory set still works */ }
        }

        // Start a clean, per-account set. Called on sign-in when the account
        // changed (and on sign-out), never on a page reload of the SAME user.
        function resetDuelReminderSnoozes(ownerId) {
            duelReminderSnoozes = new Map();
            duelReminderSnoozeOwner = String(ownerId || '');
            try {
                sessionStorage.setItem(DUEL_REMINDER_SNOOZE_STORAGE_KEY, '[]');
                sessionStorage.setItem(DUEL_REMINDER_OWNER_KEY, duelReminderSnoozeOwner);
            } catch (error) { /* storage unavailable */ }
        }

        function isDuelReminderSnoozed(key) {
            const value = String(key || '');
            const until = Number(duelReminderSnoozes.get(value) || 0);
            if (!value || until <= Date.now()) {
                duelReminderSnoozes.delete(value);
                return false;
            }
            return true;
        }

        // A stable key for one opponent hand-off: the row's turn counter when
        // present, else the row's timestamp fields, else the notification id.
        function poolTurnKeyFor(row, matchId) {
            const match = String(matchId || row?.match_id || row?.challenge_id || row?.source_challenge_id || '');
            const turn = row?.turn_number ?? row?.turn_count ?? row?.turn;
            const stamp = row?.updated_at || row?.turn_started_at || row?.created_at || '';
            const key = `${match}:${turn ?? stamp}`;
            if (match && (turn !== undefined || stamp)) return key;
            return row?.id ? `${match}:n${row.id}` : '';
        }

        function showPoolTurnToast(notification) {
            if (!notification?.challenge_id) return;
            const isChallengeReminder = notification.reminder_kind === 'challenge';
            const reminderKind = isChallengeReminder ? 'challenge' : 'pool_turn';
            if (isChallengeReminder ? !!activeTimedMatch : (activeTimedMatch && activeTimedMatch.gameId === '8ball')) return;
            if (isDuelReminderSnoozed(notification.turn_key)) return;
            if (!isChallengeReminder) {
                const watchMatchId = notification.match_id || notification.source_challenge_id || notification.challenge_id;
                if (watchMatchId) watchPoolTurnForMatch(watchMatchId);
            }
            let toast = document.getElementById('pool-turn-toast');
            if (!toast) {
                toast = document.createElement('div');
                toast.id = 'pool-turn-toast';
                toast.setAttribute('role', 'button');
                toast.setAttribute('tabindex', '0');
                toast.setAttribute('aria-live', 'polite');
                toast.setAttribute('aria-label', 'Challenge reminder. Tap to open, or swipe up to snooze.');
                const text = document.createElement('div');
                text.className = 'pool-turn-toast-text';
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'pool-turn-toast-btn';
                button.textContent = 'Your Turn! Open';
                // The message itself is not a click target: every tap lands on
                // the banner, which opens the turn. The button stops its own
                // propagation so a tap never opens twice.
                text.style.pointerEvents = 'none';
                button.addEventListener('click', event => {
                    event.preventDefault();
                    event.stopPropagation();
                    if (isSwipeGuardActive(toast)) return;
                    // Cancel the auto-hide so it doesn't fire while the match is opening.
                    cancelPoolTurnAutoHide(toast);
                    // Distinct Web Audio click sound (no external file — inline synthesis).
                    try {
                        const ctx = new (window.AudioContext || window.webkitAudioContext)();
                        const o = ctx.createOscillator(); const g = ctx.createGain();
                        o.type = 'sine'; o.frequency.setValueAtTime(880, ctx.currentTime);
                        o.frequency.exponentialRampToValueAtTime(440, ctx.currentTime + 0.08);
                        g.gain.setValueAtTime(0.28, ctx.currentTime);
                        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
                        o.connect(g); g.connect(ctx.destination);
                        o.start(); o.stop(ctx.currentTime + 0.14);
                    } catch (e) { /* audio context not available */ }
                    openPoolTurnToast(toast);
                });
                // A small clock pill inside the banner: the player can see how
                // long is left on their turn without opening the table.
                const clock = document.createElement('span');
                clock.className = 'pool-turn-toast-clock';
                clock.setAttribute('aria-hidden', 'true');
                clock.style.pointerEvents = 'none';
                text.append(clock);
                toast.append(text, button);
                document.body.appendChild(toast);
                attachPoolToastSwipe(toast);
            }
            applyToastStyles(toast);
            toast.dataset.challengeId = String(notification.challenge_id);
            toast.dataset.matchId = String(notification.match_id || notification.source_challenge_id || notification.challenge_id || '');
            toast.dataset.turnKey = String(notification.turn_key || '');
            toast.dataset.reminderKind = reminderKind;
            toast.dataset.swipeGuard = '0';
            resetPoolToastAccent(toast);
            const textEl = toast.querySelector('.pool-turn-toast-text');
            const clockEl = textEl.querySelector('.pool-turn-toast-clock');
            if (isChallengeReminder) {
                const title = GAME_CATALOG.find(game => game.id === notification.game_id)?.title || notification.game_title || 'Game';
                textEl.textContent = `${title} challenge is waiting. Play against ${notification.opponent_name || 'your opponent'}.`;
                if (clockEl) {
                    clockEl.style.display = 'none';
                    textEl.append(clockEl);
                }
                toast.querySelector('.pool-turn-toast-btn').textContent = 'Play Match';
            } else {
                textEl.textContent = 'Your Turn! Your 8-Ball Pool opponent has finished their turn. ';
                if (clockEl) textEl.append(clockEl);
                if (clockEl) {
                    clockEl.style.display = 'inline-block';
                    clockEl.textContent = poolTurnBaselineByMatch[toast.dataset.matchId]
                        ? formatPoolCountdown(poolTurnSecondsLeft(toast.dataset.matchId))
                        : '…';
                    clockEl.style.cssText = 'display:inline-block;margin-left:6px;padding:1px 7px;border-radius:999px;background:rgba(52,211,153,.18);color:#a7f3d0;font:900 12px/1.5 ui-monospace,monospace;letter-spacing:.02em;vertical-align:baseline';
                }
                toast.querySelector('.pool-turn-toast-btn').textContent = 'Your Turn! Open';
            }
            toast.classList.remove('hidden');
            // Re-entry from the hidden state: force the browser to see the
            // start transform before the transition back to rest.
            void toast.offsetWidth;
            toast.style.transition = 'transform .2s ease-out, opacity .2s ease-out';
            toast.style.transform = 'translate3d(0,0,0)';
            toast.style.opacity = '1';
            if (isChallengeReminder) {
                stopPoolTurnCountdown();
            } else {
                startPoolTurnCountdown();
                void syncPoolTurnBaseline(toast.dataset.matchId).then(() => {
                    if (!toast.classList.contains('hidden')) startPoolTurnCountdown();
                });
            }
            armPoolTurnAutoHide(toast, DUEL_REMINDER_VISIBLE_MS);
        }

        const UNPLAYED_DUEL_REMINDER_POLL_MS = 30 * 1000;
        let unplayedDuelReminderPoll = null;
        let unplayedDuelReminderInFlight = false;
        let unplayedDuelReminderVisibilityBound = false;

        async function refreshUnplayedDuelReminder() {
            if (!activeUser?.id || activeUser.isGuest || unplayedDuelReminderInFlight) return;
            const toast = document.getElementById('pool-turn-toast');
            if (activeTimedMatch || activeDuelSearch) {
                if (toast?.dataset.reminderKind === 'challenge' && !toast.classList.contains('hidden')) {
                    hidePoolTurnToast(toast, { remember: false });
                }
                return;
            }

            const userId = String(activeUser.id);
            const client = getSupabaseAuthClient();
            if (!client) throw new Error('The challenge service is unavailable.');
            unplayedDuelReminderInFlight = true;
            try {
                const { data, error } = await client
                    .from('stake_challenges')
                    .select('id, game_id, opponent_id, opponent_name, status, score_submitted_at, settled_at, refund_amount, created_at')
                    .eq('user_id', userId)
                    .not('opponent_id', 'is', null)
                    .is('score_submitted_at', null)
                    .is('settled_at', null)
                    .is('refund_amount', null)
                    .in('status', ['playing', 'queued', 'solo'])
                    .neq('game_id', '8ball')
                    .order('created_at', { ascending: true })
                    .limit(20);
                if (error) throw error;
                if (String(activeUser?.id || '') !== userId) return;

                const pending = (data || []).find(challenge =>
                    !isDuelReminderSnoozed(`duel:${challenge.id}`)
                );
                const currentToast = document.getElementById('pool-turn-toast');
                if (!pending) {
                    if (currentToast?.dataset.reminderKind === 'challenge'
                        && !currentToast.classList.contains('hidden')) {
                        hidePoolTurnToast(currentToast, { remember: false });
                    }
                    return;
                }
                if (currentToast && !currentToast.classList.contains('hidden')) {
                    if (currentToast.dataset.reminderKind === 'challenge'
                        && currentToast.dataset.challengeId === String(pending.id)) return;
                    return;
                }

                showPoolTurnToast({
                    challenge_id: String(pending.id),
                    match_id: String(pending.id),
                    turn_key: `duel:${pending.id}`,
                    reminder_kind: 'challenge',
                    game_id: pending.game_id,
                    opponent_name: pending.opponent_name
                });
            } finally {
                unplayedDuelReminderInFlight = false;
            }
        }

        function startUnplayedDuelReminderPolling() {
            clearInterval(unplayedDuelReminderPoll);
            void refreshUnplayedDuelReminder().catch(error => {
                console.warn('Could not load unplayed challenge reminders:', error);
            });
            unplayedDuelReminderPoll = setInterval(() => {
                void refreshUnplayedDuelReminder().catch(error => {
                    console.warn('Could not refresh unplayed challenge reminders:', error);
                });
            }, UNPLAYED_DUEL_REMINDER_POLL_MS);
            if (!unplayedDuelReminderVisibilityBound) {
                unplayedDuelReminderVisibilityBound = true;
                document.addEventListener('visibilitychange', () => {
                    if (document.visibilityState !== 'visible') return;
                    void refreshUnplayedDuelReminder().catch(error => {
                        console.warn('Could not refresh unplayed challenge reminders:', error);
                    });
                });
            }
        }

        function stopUnplayedDuelReminderPolling() {
            clearInterval(unplayedDuelReminderPoll);
            unplayedDuelReminderPoll = null;
            const toast = document.getElementById('pool-turn-toast');
            if (toast && !toast.classList.contains('hidden')) {
                hidePoolTurnToast(toast, { remember: false });
            }
        }

        // Distinct Web Audio "click" for the banner's Open button. One shared
        // AudioContext, created/resumed inside the tap gesture, so a click is
        // actually audible on iOS (a fresh suspended context is silent).
        let oddzoneClickAudioCtx = null;
        function playPoolTurnClickSound() {
            try {
                const Ctor = window.AudioContext || window.webkitAudioContext;
                if (!Ctor) return;
                if (!oddzoneClickAudioCtx) oddzoneClickAudioCtx = new Ctor();
                const ctx = oddzoneClickAudioCtx;
                if (ctx.state === 'suspended' && typeof ctx.resume === 'function') { void ctx.resume().catch(() => {}); }
                const start = ctx.currentTime;
                const o = ctx.createOscillator();
                const g = ctx.createGain();
                o.type = 'sine';
                o.frequency.setValueAtTime(880, start);
                o.frequency.exponentialRampToValueAtTime(440, start + 0.08);
                g.gain.setValueAtTime(0.28, start);
                g.gain.exponentialRampToValueAtTime(0.001, start + 0.12);
                o.connect(g);
                g.connect(ctx.destination);
                o.start(start);
                o.stop(start + 0.14);
            } catch (e) { /* audio not available: the tap still opens the match */ }
        }

        // Put the banner back to its "Your Turn" colours after a deadline
        // toast has recoloured it.
        function resetPoolToastAccent(toast) {
            if (!toast) return;
            toast.style.border = '1px solid rgba(52,211,153,.5)';
            toast.style.background = '#10231f';
            const button = toast.querySelector('.pool-turn-toast-btn');
            if (button) {
                button.style.background = '#34d399';
                button.style.color = '#06251b';
                button.textContent = 'Your Turn! Open';
            }
        }

        // Open the turn the banner is advertising. Works from Home or from any
        // other screen: the arena is a full-screen layer, so it is raised on
        // top of whatever tab the player is on.
        let poolTurnOpenInFlight = false;
        function openPoolTurnToast(toast) {
            if (!toast) return;
            const challengeId = String(toast.dataset.challengeId || '');
            playPoolTurnClickSound();
            hidePoolTurnToast(toast);
            if (toast.dataset.reminderKind === 'challenge') {
                void openDuelFromNotification(challengeId);
                return;
            }
            if (!challengeId) {
                // Never a dead click: with no id, ask the server which of this
                // player's pool matches is actually on their turn.
                void openMyLivePoolTurn();
                return;
            }
            openPoolMatchById(challengeId);
        }

        // One click = one launch. Repeat taps while the status read is in
        // flight are ignored instead of queueing a second arena.
        function openPoolMatchById(challengeId) {
            const id = String(challengeId || '');
            if (!id) return;
            if (poolTurnOpenInFlight) {
                // A repeat tap on a launch that never completed (a dropped
                // network read) must not be swallowed forever: allow a retry.
                if (Date.now() - (Number(poolTurnOpenStartedAt) || 0) < 15000) return;
            }
            poolTurnOpenInFlight = true;
            poolTurnOpenStartedAt = Date.now();
            selectedGameId = POOL_MATCH_GAME;
            selectedGameTitle = '8-Ball Pool';
            poolStatusChallengeId = id;
            showArenaLoading({ title: '8-Ball Pool' }, 'Checking your turn…');
            // The banner is a shortcut to the same fresh-status path the lobby
            // button uses, so a tap can never land on a stale turn.
            Promise.resolve(checkPoolStatusNow(id))
                .catch(error => {
                    console.error('Could not open the pool turn from the banner:', error);
                    hideArenaLoading();
                    document.getElementById('game-arena-modal')?.classList.add('hidden');
                    setStakeErr(error?.message || 'Could not open your 8-Ball turn.');
                })
                .finally(() => { poolTurnOpenInFlight = false; poolTurnOpenStartedAt = 0; });
        }

        // Fallback for a banner without a challenge id: find the player's own
        // pool_matches row that is on their turn right now and open that.
        async function openMyLivePoolTurn() {
            if (poolTurnOpenInFlight && Date.now() - (Number(poolTurnOpenStartedAt) || 0) < 15000) return;
            poolTurnOpenInFlight = true;
            poolTurnOpenStartedAt = Date.now();
            try {
                const client = getSupabaseAuthClient();
                if (!client || !activeUser?.id || activeUser.isGuest) return;
                const { data, error } = await client
                    .from('pool_matches')
                    .select('*')
                    .or(`player_a_id.eq.${activeUser.id},player_b_id.eq.${activeUser.id}`)
                    .order('updated_at', { ascending: false })
                    .limit(10)
                    .setHeader('Cache-Control', 'no-cache');
                if (error) throw error;
                const mine = (data || []).find(row => {
                    const seat = poolRowSeatForMe(row);
                    return seat >= 0 && !!row.player_b_id && !poolRowIsFinished(row)
                        && Number(row.current_turn) === seat;
                });
                if (!mine) return;
                const seat = poolRowSeatForMe(mine);
                const myChallengeId = seat === 1 ? mine.player_b_challenge_id : mine.player_a_challenge_id;
                openPoolMatchById(String(myChallengeId || mine.challenge_id || ''));
            } catch (error) {
                console.error('Could not find your live 8-Ball turn:', error);
            } finally {
                // Released here so the follow-up open is not blocked by this
                // lookup; openPoolMatchById takes its own guard.
                poolTurnOpenInFlight = false;
                poolTurnOpenStartedAt = 0;
            }
        }
        let poolTurnOpenStartedAt = 0;

        /* 5-minute deadline banner.
         *
         * Same element, same gesture handling and same viewport-safe layout as
         * the "Your Turn!" banner, so a warning behaves like a notification
         * rather than a different widget: tap to open the match, swipe up to
         * dismiss. Colour changes with severity (amber = about to expire,
         * rose = already forfeited, emerald = the rival forfeited). */
        function showPoolDeadlineToast(row) {
            const toast = document.getElementById('pool-turn-toast');
            if (!toast || !row) return;
            const kind = String(row.kind || '').toLowerCase();
            const lost = kind.includes('timeout_loss');
            const won = kind.includes('timeout_win');
            const text = lost
                ? 'Time up — your 8-Ball match was awarded to your opponent.'
                : won
                    ? 'Your opponent ran out of time. The 8-Ball match is yours.'
                    : (row.body || 'Your 8-Ball turn is about to expire. Play now or forfeit the match.');
            toast.dataset.challengeId = String(row.challenge_id || toast.dataset.challengeId || '');
            toast.dataset.reminderKind = 'pool_turn';
            toast.dataset.turnKey = `deadline:${row.id || row.challenge_id || ''}`;
            toast.dataset.swipeGuard = '0';
            const textEl = toast.querySelector('.pool-turn-toast-text');
            const clockEl = textEl.querySelector('.pool-turn-toast-clock');
            textEl.textContent = text;
            if (clockEl) {
                clockEl.style.display = 'none';
                textEl.append(clockEl);
            }
            const button = toast.querySelector('.pool-turn-toast-btn');
            if (button) button.textContent = lost || won ? 'View Match' : 'Play Now';
            applyToastStyles(toast);
            const accent = lost ? 'rgba(244,114,114,.55)' : won ? 'rgba(52,211,153,.55)' : 'rgba(251,191,36,.6)';
            const bg = lost ? '#2a1518' : won ? '#10231f' : '#2a2313';
            const btnBg = lost ? '#f87171' : won ? '#34d399' : '#fbbf24';
            toast.style.border = `1px solid ${accent}`;
            toast.style.background = bg;
            if (button) button.style.background = btnBg;
            toast.classList.remove('hidden');
            void toast.offsetWidth;
            toast.style.transition = 'transform .2s ease-out, opacity .2s ease-out';
            toast.style.transform = 'translate3d(0,0,0)';
            toast.style.opacity = '1';
            // A deadline warning is NOT dismissed on a timer: it stays until
            // the player acts or swipes it away. A decided outcome still
            // clears itself after 12 s (through the same single timer).
            if (won || lost) armPoolTurnAutoHide(toast, 12000);
            else cancelPoolTurnAutoHide(toast);
        }

        /* SWIPE-UP TO DISMISS.
         *
         * Three input sources, because phones disagree about which one they
         * deliver and Safari's default scrolling can cancel whichever it likes:
         *   - pointer events (Chrome/Android, iPadOS, desktop)
         *   - touch events (older iOS Safari, which may not emit pointermove)
         *   - a plain click/tap, which only opens the turn (never both).
         * `touch-action:none` on the banner is what stops Safari from turning
         * the vertical drag into a page scroll and firing pointercancel first.
         */
        function attachPoolToastSwipe(toast) {
            const SWIPE_DISMISS_PX = 36;   // travel that counts as a swipe
            const SWIPE_START_PX = 6;      // travel that proves a drag, not a tap
            let startY = null;
            let startX = 0;
            let activeId = null;
            let mode = null;               // 'pointer' | 'touch'
            let dragging = false;

            const begin = (id, x, y) => {
                // A banner that is already hidden must not start a gesture:
                // its timers are gone and its key is already dismissed.
                if (toast.classList.contains('hidden')) return;
                startY = y;
                startX = x;
                activeId = id;
                dragging = false;
                toast.dataset.swipeGuard = '0';
                toast.style.transition = 'none';
            };

            const move = (x, y) => {
                if (startY === null) return;
                const dy = y - startY;
                const dx = x - startX;
                // Upward travel moves the banner straight up the Y axis. The X
                // component is ALWAYS the -50% centring term: a swipe must never
                // slide the card sideways, so horizontal movement is ignored and
                // the transform is rebuilt from scratch every frame.
                if (dy < 0 && Math.abs(dy) >= Math.abs(dx)) {
                    if (Math.abs(dy) > SWIPE_START_PX) { swallowNextClick(toast); dragging = true; }
                    toast.style.transform = `translate3d(0, ${Math.max(dy, -160)}px, 0)`;
                    toast.style.opacity = String(Math.max(0, 1 - Math.abs(dy) / 120));
                }
            };

            const end = (x, y) => {
                if (startY === null) return;
                const dy = (typeof y === 'number' ? y : startY) - startY;
                const dx = Math.abs((typeof x === 'number' ? x : startX) - startX);
                startY = null;
                activeId = null;
                // A fast flick up counts even if it did not travel far: the
                // gesture is "up", so it dismisses rather than snapping back.
                if (dy <= -SWIPE_DISMISS_PX && Math.abs(dy) >= dx) {
                    // hidePoolTurnToast() also cancels the ~5 s auto-hide, stops
                    // the countdown interval and marks the turn key dismissed.
                    hidePoolTurnToast(toast);
                } else {
                    // Not far enough (or not a vertical gesture): spring back and
                    // clear the tap guard so the next genuine tap still opens
                    // the turn. A dismissal never reaches this branch, so the
                    // card can never be pulled back down after being hidden.
                    toast.style.transition = 'transform .2s ease-out, opacity .2s ease-out';
                    toast.style.transform = 'translate3d(0,0,0)';
                    toast.style.opacity = '1';
                    setTimeout(() => { if (!toast.classList.contains('hidden')) toast.dataset.swipeGuard = '0'; }, 60);
                }
            };

            // ── pointer ──────────────────────────────────────────────────────
            toast.addEventListener('pointerdown', event => {
                if (event.pointerType === 'mouse' && event.button > 0) return;
                // Pointer events win when the browser delivers both; the touch
                // fallback below bails out once this flag is set.
                mode = 'pointer';
                try { toast.setPointerCapture(event.pointerId); } catch (e) {}
                begin(event.pointerId, event.clientX, event.clientY);
            });
            toast.addEventListener('pointermove', event => {
                if (mode !== 'pointer' || event.pointerId !== activeId) return;
                move(event.clientX, event.clientY);
            }, { passive: true });
            const pointerEnd = event => {
                if (mode !== 'pointer' || event.pointerId !== activeId) return;
                end(event.clientX, event.clientY);
            };
            toast.addEventListener('pointerup', pointerEnd);
            toast.addEventListener('pointercancel', pointerEnd);

            // ── touch (iOS Safari fallback) ──────────────────────────────────
            toast.addEventListener('touchstart', event => {
                if (mode === 'pointer') return;
                const t = event.changedTouches[0];
                if (!t) return;
                mode = 'touch';
                begin(t.identifier, t.clientX, t.clientY);
            }, { passive: true });
            toast.addEventListener('touchmove', event => {
                if (mode !== 'touch') return;
                const t = event.changedTouches[0];
                if (!t || t.identifier !== activeId) return;
                move(t.clientX, t.clientY);
            }, { passive: true });
            const touchEnd = event => {
                if (mode !== 'touch') return;
                const t = [...event.changedTouches].find(touch => touch.identifier === activeId);
                end(t ? t.clientX : undefined, t ? t.clientY : undefined);
            };
            toast.addEventListener('touchend', touchEnd);
            toast.addEventListener('touchcancel', touchEnd);

            // ── tap / keyboard ───────────────────────────────────────────────
            toast.addEventListener('click', () => {
                if (isSwipeGuardActive(toast)) return;
                openPoolTurnToast(toast);
            });
            toast.addEventListener('keydown', event => {
                if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openPoolTurnToast(toast); }
            });

            // Rotating or resizing re-fits the banner to the new viewport.
            window.addEventListener('resize', () => applyToastStyles(toast), { passive: true });
            window.addEventListener('orientationchange', () => setTimeout(() => applyToastStyles(toast), 120), { passive: true });
        }

        /* THE NEXT TURN RE-RAISES THE BANNER.
         *
         * A swipe-up only dismisses THIS turn. When the rival finishes their
         * next turn the player must be told again -- and told with the NEW
         * turn's clock, not the old one. This watches the shared pool_matches
         * row (turn number + current seat) and re-raises the banner for every
         * hand-off onto this player's seat, including one that happened while
         * the tab was asleep and the realtime socket had dropped.
         */
        let poolTurnWatchChannel = null;
        let poolTurnWatchKey = '';
        let poolTurnWatchInterval = null;

        function stopPoolTurnWatch() {
            clearInterval(poolTurnWatchInterval);
            poolTurnWatchInterval = null;
            const client = getSupabaseAuthClient();
            if (poolTurnWatchChannel && client) {
                try { client.removeChannel(poolTurnWatchChannel); } catch (error) { /* already gone */ }
            }
            poolTurnWatchChannel = null;
            poolTurnWatchKey = '';
        }

        function watchPoolTurnForMatch(matchId) {
            const key = String(matchId || '');
            if (!key || key === poolTurnWatchKey) return;
            stopPoolTurnWatch();
            poolTurnWatchKey = key;
            const client = getSupabaseAuthClient();
            if (!client || !activeUser?.id || activeUser.isGuest) return;

            const check = async () => {
                // Don't nag a player who is already at the table.
                if (activeTimedMatch && activeTimedMatch.gameId === '8ball') return;
                const row = await fetchPoolMatchBySharedId(client, key).catch(() => null);
                if (!row) return;
                const seat = poolRowSeatForMe(row);
                if (seat < 0 || !row.player_b_id) return;
                if (poolRowIsFinished(row) || !poolRowIsActive(row)) {
                    // The rack is decided (or the table was just handed off):
                    // nothing left to notify for THIS match, so stop polling. A
                    // later notification starts a fresh watch.
                    stopPoolTurnWatch();
                    return;
                }
                const myChallengeId = seat === 1 ? row.player_b_challenge_id : row.player_a_challenge_id;
                if (!myChallengeId) {
                    stopPoolTurnWatch();
                    return;
                }
                let challengePending = false;
                try {
                    challengePending = await isPendingPoolChallenge(client, myChallengeId);
                } catch (error) {
                    console.warn('Could not validate the pool challenge before notifying:', error);
                    return;
                }
                if (!challengePending) {
                    stopPoolTurnWatch();
                    return;
                }
                if (Number(row.current_turn) !== seat) {
                    return;
                }
                // ONE key per opponent hand-off. The snooze expires so the
                // same unplayed turn can remind again; a new hand-off gets a
                // new key immediately.
                const turnKey = poolTurnKeyFor(row, key);
                const toast = document.getElementById('pool-turn-toast');
                if (toast && !toast.classList.contains('hidden')) {
                    if (toast.dataset.reminderKind !== 'challenge') return;
                    hidePoolTurnToast(toast, { remember: false });
                }
                if (isDuelReminderSnoozed(turnKey)) return;
                showPoolTurnToast({
                    challenge_id: String(myChallengeId),
                    match_id: key,
                    source_challenge_id: String(myChallengeId),
                    turn_key: turnKey
                });
                renderActiveChallenges();
            };

            if (typeof client.channel === 'function') {
                poolTurnWatchChannel = client
                    .channel(`pool-turn-watch:${key}`)
                    .on('postgres_changes', {
                        event: '*', schema: 'public', table: 'pool_matches', filter: `challenge_id=eq.${key}`
                    }, () => { void check(); })
                    .subscribe();
            }
            // The socket is a convenience; the poll is the guarantee (background
            // tabs and dropped sockets are the normal case on a phone).
            void check();
            poolTurnWatchInterval = setInterval(() => { void check(); }, 20000);
            // Coming back to the tab re-checks ONCE. Without this a hand-off
            // that arrived while the tab was asleep was only noticed up to 20 s
            // later -- and the stale row it then saw could raise the banner
            // again. The dismissed key set makes the re-check silent for a
            // turn that was already shown.
            if (!poolTurnVisibilityBound) {
                poolTurnVisibilityBound = true;
                document.addEventListener('visibilitychange', () => {
                    if (document.visibilityState !== 'visible') return;
                    if (!poolTurnWatchKey) return;
                    // The interval belongs to the CURRENT watch; re-run exactly
                    // the same check through a queued tick instead of adding a
                    // second listener (and a second poll) per raise.
                    clearInterval(poolTurnWatchInterval);
                    void check();
                    poolTurnWatchInterval = setInterval(() => { void check(); }, 20000);
                });
            }
        }
        let poolTurnVisibilityBound = false;

        function subscribePoolTurnNotifications() {
            const client = getSupabaseAuthClient();
            if (!client || !activeUser?.id || activeUser.isGuest || typeof client.channel !== 'function') return;
            if (poolTurnNotificationsChannel) {
                try { client.removeChannel(poolTurnNotificationsChannel); } catch (error) {
                    console.warn('Could not replace the pool-turn notification channel:', error);
                }
            }
            // The notification row exists because the rival's device finished
            // its turn. Show it on INSERT (realtime) and, as a fallback for a
            // dropped socket, when a fresh row is fetched.
            lastSeenPoolTurnNotificationId = null;
            lastSeenPoolDeadlineNotificationId = null;
            poolTurnNotificationsChannel = client.channel(`pool-turn-notifications:${activeUser.id}`)
                .on('postgres_changes', {
                    event: 'INSERT',
                    schema: 'public',
                    table: 'player_notifications',
                    filter: `user_id=eq.${activeUser.id}`
                }, payload => {
                    const row = payload.new || {};
                    if (isPoolDeadlineNotification(row)) {
                        showPoolDeadlineToast(row);
                        void loadDuelNotifications().catch(error => console.error('Could not refresh pool deadline notifications:', error));
                        return;
                    }
                    if (!isPoolTurnNotification(row)) return;
                    // The notification row is stamped once per hand-off, so its
                    // id is this turn's key; the watcher/loader attach the
                    // pool_matches turn counter as a second line of defence.
                    // The client re-reads the live pool row before showing any
                    // turn alert; notifications can outlive their match.
                    void loadDuelNotifications().catch(error => console.error('Could not refresh pool-turn notifications:', error));
                    renderActiveChallenges();
                })
                .subscribe(status => {
                    if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                        console.warn('Pool-turn notifications realtime status:', status);
                    }
                });
        }

        // A turn-ready row for POOL, in any casing the backend uses.
        function isPoolTurnNotification(row) {
            const kind = String(row?.kind || '').toLowerCase();
            if (!kind) return false;
            if (isPoolDeadlineNotification(row)) return false;
            return kind.includes('pool_turn') || kind.includes('pool-turn') || kind.includes('turn_ready');
        }

        // The 5-minute deadline notice (warn_stalled_pool_turns) and its
        // outcomes. Shown on the same banner so a player who is not staring at
        // My Games still learns their turn is about to expire.
        function isPoolDeadlineNotification(row) {
            const kind = String(row?.kind || '').toLowerCase();
            return kind.includes('pool_turn_deadline') || kind.includes('pool_turn_timeout');
        }

        let lastSeenPoolTurnNotificationId = null;

        // Fallback path: the same banner is raised for a turn-ready row seen in
        // the periodic/notification read, so a missed realtime event does not
        // leave the player uninformed that it is now their turn.
        function maybeShowPoolTurnFromRows(rows) {
            if (typeof document.hidden === 'boolean' && document.hidden) return;
            const newest = (rows || []).find(isPoolTurnNotification);
            if (!newest || String(newest.id) === String(lastSeenPoolTurnNotificationId)) return;
            lastSeenPoolTurnNotificationId = newest.id;
            const turnKey = poolTurnKeyFor(newest, newest.match_id || newest.challenge_id);
            const watchMatchId = newest.match_id || newest.source_challenge_id || newest.challenge_id;
            if (watchMatchId) watchPoolTurnForMatch(watchMatchId);
            // Read status does not mean the player has taken their turn. Keep
            // watching until the live match changes; snoozes only delay repeats.
            if (isDuelReminderSnoozed(turnKey)) return;
            showPoolTurnToast({ ...newest, turn_key: turnKey });
        }

        // Same fallback for deadline notices: a missed realtime INSERT must not
        // leave a player unaware their turn is expiring (or expired).
        let lastSeenPoolDeadlineNotificationId = null;
        function maybeShowPoolDeadlineFromRows(rows) {
            if (typeof document.hidden === 'boolean' && document.hidden) return;
            const newest = (rows || []).find(isPoolDeadlineNotification);
            if (!newest || String(newest.id) === String(lastSeenPoolDeadlineNotificationId)) return;
            lastSeenPoolDeadlineNotificationId = newest.id;
            if (!newest.read_at) showPoolDeadlineToast(newest);
        }

        async function loadDuelNotifications() {
            if (!activeUser?.id || activeUser.isGuest) {
                remoteDuelNotifications = [];
                renderNotifications();
                return;
            }
            const client = getSupabaseAuthClient();
            if (!client) throw new Error('The notification service is unavailable.');
            const { data, error } = await client
                .from('player_notifications')
                .select('id, challenge_id, source_challenge_id, kind, title, body, created_at, read_at')
                .eq('user_id', activeUser.id)
                .order('created_at', { ascending: false })
                .limit(50);
            if (error) throw error;
            maybeShowPoolDeadlineFromRows(data || []);
            let currentNotifications;
            try {
                currentNotifications = await keepCurrentPoolTurnNotifications(data || []);
            } catch (validationError) {
                console.warn('Could not validate pending pool-turn notifications:', validationError);
                currentNotifications = (data || []).filter(notification => !isPoolTurnNotification(notification));
            }
            maybeShowPoolTurnFromRows(currentNotifications);
            remoteDuelNotifications = currentNotifications.map(notification => ({
                id: `server-${notification.id}`,
                serverId: notification.id,
                eventKey: `${notification.kind}:${notification.source_challenge_id}`,
                challengeId: notification.challenge_id,
                title: notification.title,
                desc: notification.body,
                time: notification.created_at ? new Date(notification.created_at).toLocaleString() : 'Recent',
                timestamp: notification.created_at ? new Date(notification.created_at).getTime() : Date.now(),
                icon: notification.kind === 'pool_turn_ready' ? 'fa-bullseye'
                    : notification.kind.includes('loss') ? 'fa-circle-xmark'
                    : notification.kind.includes('win') ? 'fa-trophy' : 'fa-swords',
                tone: notification.kind === 'pool_turn_ready' ? 'text-emerald-300 bg-emerald-400/20'
                    : notification.kind.includes('loss') ? 'text-rose-400 bg-rose-400/20'
                    : notification.kind.includes('win') ? 'text-amber-400 bg-amber-400/20'
                    : 'text-cyan-400 bg-cyan-400/20',
                read: Boolean(notification.read_at)
            }));
            renderNotifications();
            updateNotificationBadge();
        }

        async function markAllNotificationsRead() {
            const notifs = getStoredNotifications().map(n => ({ ...n, read: true }));
            saveStoredNotifications(notifs);
            const unreadServerIds = remoteDuelNotifications
                .filter(notification => !notification.read)
                .map(notification => notification.serverId);
            if (unreadServerIds.length && activeUser?.id && !activeUser.isGuest) {
                const client = getSupabaseAuthClient();
                if (!client) {
                    const status = document.getElementById('notifications-sync-status');
                    if (status) status.textContent = 'The notification service is unavailable.';
                    return;
                }
                const { error } = await client
                    .from('player_notifications')
                    .update({ read_at: new Date().toISOString() })
                    .eq('user_id', activeUser.id)
                    .in('id', unreadServerIds);
                if (error) {
                    const status = document.getElementById('notifications-sync-status');
                    if (status) status.textContent = error.message || 'Could not mark server notifications as read.';
                    return;
                }
                remoteDuelNotifications = remoteDuelNotifications.map(notification => ({
                    ...notification,
                    read: true
                }));
            }
            const status = document.getElementById('notifications-sync-status');
            if (status) status.textContent = '';
            renderNotifications();
            updateNotificationBadge();
        }

        function renderNotifications() {
            const list = document.getElementById('notifications-list');
            if (!list) return;
            const localNotifications = getStoredNotifications();
            const serverEventKeys = new Set(remoteDuelNotifications.map(notification => notification.eventKey));
            const notifs = [...remoteDuelNotifications,
                ...localNotifications.filter(notification => !serverEventKeys.has(notification.eventKey))]
                .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
            list.innerHTML = notifs.map(n => {
                const tone = n.tone || (n.type === 'warning'
                    ? 'text-amber-400 bg-amber-400/20'
                    : 'text-cyan-400 bg-cyan-400/20');
                const icon = n.icon || (n.type === 'warning' ? 'fa-triangle-exclamation' : 'fa-bell');
                const time = n.time || n.timeLabel || (n.timestamp ? new Date(n.timestamp).toLocaleString() : 'Recent');
                const isPoolTurn = n.eventKey?.startsWith('pool_turn_ready:');
                const challengeAction = /^[0-9a-f-]{36}$/i.test(n.challengeId || '')
                    ? `<button type="button" onclick="openDuelFromNotification('${n.challengeId}', ${isPoolTurn})" class="mt-2 rounded-lg ${isPoolTurn ? 'bg-emerald-400/20 text-emerald-200' : 'bg-cyan-500/20 text-cyan-200'} px-3 py-1.5 text-[10px] font-bold">${isPoolTurn ? 'Your Turn! · Open 8-Ball' : 'Open challenge'}</button>`
                    : '';
                return `
                <div class="app-row p-3.5 flex items-start gap-3 rounded-2xl border ${n.read ? 'border-white/5 opacity-60' : 'border-white/10 bg-white/5'}">
                    <div class="w-9 h-9 rounded-xl ${tone} flex items-center justify-center shrink-0 text-sm">
                        <i class="fa-solid ${icon}"></i>
                    </div>
                    <div class="flex-1 min-w-0">
                        <div class="flex items-center justify-between">
                            <p class="text-xs font-bold text-white truncate">${n.title}</p>
                            <span class="text-[9px] text-slate-500">${time}</span>
                        </div>
                        <p class="text-[11px] text-slate-300 mt-0.5 leading-4">${n.desc || n.body || ''}</p>
                        ${challengeAction}
                    </div>
                </div>
            `;
            }).join('');
            updateNotificationBadge();
        }

        // ── 24/7 SUPPORT MODAL ───────────────────────────────────────────────
        function openSupportModal() {
            document.getElementById('support-modal')?.classList.remove('hidden');
        }

        function closeSupportModal() {
            document.getElementById('support-modal')?.classList.add('hidden');
        }

        // ── RECENT ACTIVITY EXPLORER & RECEIPTS ──────────────────────────────
        let currentActivityFilter = 'all';

        function getAllActivities() {
            const txs = JSON.parse(localStorage.getItem(STORAGE_KEYS.transactions) || '[]').map(tx => ({
                id: tx.reference || ('TX-' + Math.random().toString(36).slice(2, 8).toUpperCase()),
                kind: 'transaction',
                title: tx.title || 'Transaction',
                detail: tx.detail || '',
                amount: tx.amount ? `₦${Number(tx.amount).toLocaleString()}` : '',
                type: tx.type || 'info',
                timestamp: tx.detail || 'Recent',
                icon: tx.type === 'deposit' ? 'fa-arrow-down-left' : (tx.type === 'stake' ? 'fa-gamepad' : 'fa-receipt'),
                color: tx.type === 'deposit' ? 'text-emerald-400 bg-emerald-400/20' : (tx.type === 'stake' ? 'text-amber-400 bg-amber-400/20' : 'text-cyan-400 bg-cyan-400/20')
            }));

            const practice = readPracticeScores().map(ps => ({
                id: 'PS-' + (ps.completedAt ? new Date(ps.completedAt).getTime() : Math.random().toString(36).slice(2, 8).toUpperCase()),
                kind: 'match',
                title: `${ps.game || 'Arcade'} Score Run`,
                detail: `${(ps.score || 0).toLocaleString()} pts · ${ps.mode || 'Practice'}`,
                amount: `${(ps.score || 0).toLocaleString()} pts`,
                type: 'match',
                timestamp: ps.completedAt ? new Date(ps.completedAt).toLocaleString() : 'Recent',
                icon: 'fa-trophy',
                color: 'text-fuchsia-400 bg-fuchsia-400/20'
            }));

            return [...txs, ...practice];
        }

        function openActivityDetailsModal(filter = 'all') {
            const modal = document.getElementById('activity-details-modal');
            if (modal) modal.classList.remove('hidden');
            setActivityFilter(filter);
        }

        function closeActivityDetailsModal() {
            document.getElementById('activity-details-modal')?.classList.add('hidden');
        }

        function setActivityFilter(filter) {
            currentActivityFilter = filter;
            ['all', 'transactions', 'games'].forEach(tab => {
                const btn = document.getElementById(`act-tab-${tab}`);
                if (btn) {
                    const isActive = tab === filter;
                    btn.className = isActive
                        ? 'py-2 rounded-xl text-xs font-bold transition bg-brandPurple text-white'
                        : 'py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white transition';
                }
            });
            renderActivityList(filter);
        }

        function renderActivityList(filter) {
            const list = document.getElementById('activity-details-list') || document.getElementById('activity-items-list');
            if (!list) return;
            let items = getAllActivities();
            if (filter === 'transactions') items = items.filter(i => i.kind === 'transaction');
            else if (filter === 'games') items = items.filter(i => i.kind === 'match');

            if (!items.length) {
                list.innerHTML = '<p class="text-center py-8 text-xs text-slate-500">No activity recorded yet.</p>';
                return;
            }

            list.innerHTML = items.map(item => {
                const jsonStr = encodeURIComponent(JSON.stringify(item));
                return `
                    <div onclick="openActivityReceiptFromParam('${jsonStr}')" class="app-row p-3.5 flex items-center justify-between rounded-2xl hover:border-cyan-400/50 cursor-pointer transition group">
                        <div class="flex items-center gap-3 min-w-0">
                            <div class="w-10 h-10 rounded-xl ${item.color} flex items-center justify-center shrink-0 text-sm">
                                <i class="fa-solid ${item.icon}"></i>
                            </div>
                            <div class="min-w-0 text-left">
                                <p class="text-xs font-bold text-white group-hover:text-cyan-300 transition truncate">${item.title}</p>
                                <p class="text-[10px] text-slate-400 truncate">${item.detail}</p>
                            </div>
                        </div>
                        <div class="text-right shrink-0">
                            <p class="text-xs font-extrabold text-white">${item.amount}</p>
                            <span class="text-[9px] text-slate-500 flex items-center justify-end gap-1">Details <i class="fa-solid fa-chevron-right text-[8px]"></i></span>
                        </div>
                    </div>
                `;
            }).join('');
        }

        function openActivityReceiptFromParam(encodedStr) {
            try {
                const data = JSON.parse(decodeURIComponent(encodedStr));
                openActivityReceiptModal(data);
            } catch(e) {}
        }

        function openActivityReceiptModal(data) {
            const modal = document.getElementById('activity-receipt-modal');
            if (!modal) return;
            const titleEl = document.getElementById('receipt-title');
            const amtEl = document.getElementById('receipt-amount');
            const typeEl = document.getElementById('receipt-type');
            const statusEl = document.getElementById('receipt-status');
            const timeEl = document.getElementById('receipt-timestamp') || document.getElementById('receipt-date');
            const refEl = document.getElementById('receipt-reference') || document.getElementById('receipt-ref');

            if (titleEl) titleEl.textContent = data.title;
            if (amtEl) amtEl.textContent = data.amount || '0';
            if (typeEl) typeEl.textContent = data.kind ? data.kind.toUpperCase() : 'ACTIVITY';
            if (statusEl) statusEl.textContent = 'COMPLETED';
            if (timeEl) timeEl.textContent = data.timestamp;
            if (refEl) refEl.textContent = data.id || 'N/A';

            modal.classList.remove('hidden');
        }

        function closeActivityReceiptModal() {
            document.getElementById('activity-receipt-modal')?.classList.add('hidden');
        }

        function renderProfileRecentActivity() {
            const container = document.getElementById('profile-recent-activity-preview');
            if (!container) return;
            const items = getAllActivities().slice(0, 3);
            if (!items.length) {
                container.innerHTML = '<p class="text-xs text-slate-500 text-center py-2">No recent activity yet. Play a trial to see your log!</p>';
                return;
            }
            container.innerHTML = items.map(item => {
                const jsonStr = encodeURIComponent(JSON.stringify(item));
                return `
                    <div onclick="openActivityReceiptFromParam('${jsonStr}')" class="flex items-center justify-between p-2.5 rounded-xl bg-black/30 border border-white/5 hover:border-cyan-400/40 cursor-pointer transition">
                        <div class="flex items-center gap-2.5 min-w-0">
                            <div class="w-7 h-7 rounded-lg ${item.color} flex items-center justify-center text-xs shrink-0">
                                <i class="fa-solid ${item.icon}"></i>
                            </div>
                            <div class="min-w-0 text-left">
                                <p class="text-[11px] font-bold text-white truncate">${item.title}</p>
                                <p class="text-[9px] text-slate-400 truncate">${item.timestamp}</p>
                            </div>
                        </div>
                        <span class="text-xs font-extrabold text-cyan-300 shrink-0 ml-2">${item.amount}</span>
                    </div>
                `;
            }).join('');
        }

        // ── CUSTOM 1v1 FRIEND CHALLENGE ──────────────────────────────────────
        let customChallengeSelectedStake = 1000;
        let customChallengeGameId = '8ball';
        let customChallengeServerChallenge = null;
        let customChallengeInProgress = false;

        function getCustomChallengeStorageKeys(userId = activeUser.id) {
            return {
                active: `oddzone-active-custom-challenge:${userId}`,
                activeList: `oddzone-active-custom-challenges:${userId}`,
                pendingPrefix: `oddzone-pending-custom-challenge:${userId}:`
            };
        }

        function getStoredCustomChallengeIds(keys) {
            let ids = [];
            try {
                const stored = JSON.parse(localStorage.getItem(keys.activeList) || '[]');
                if (Array.isArray(stored)) ids = stored.map(String).filter(Boolean);
            } catch (error) {
                console.warn('Could not read saved custom challenges:', error);
            }
            const legacyId = localStorage.getItem(keys.active);
            if (legacyId && !ids.includes(legacyId)) ids.push(legacyId);
            return ids;
        }

        function rememberCustomChallenge(keys, challengeId) {
            const ids = getStoredCustomChallengeIds(keys);
            if (!ids.includes(String(challengeId))) ids.push(String(challengeId));
            localStorage.setItem(keys.activeList, JSON.stringify(ids));
            localStorage.setItem(keys.active, String(challengeId));
        }

        function forgetCustomChallenge(challengeId, userId = activeUser.id) {
            if (!userId || !challengeId) return;
            const keys = getCustomChallengeStorageKeys(userId);
            const ids = getStoredCustomChallengeIds(keys).filter(id => id !== String(challengeId));
            if (ids.length) {
                localStorage.setItem(keys.activeList, JSON.stringify(ids));
                if (localStorage.getItem(keys.active) === String(challengeId)) {
                    localStorage.setItem(keys.active, ids[ids.length - 1]);
                }
            } else {
                localStorage.removeItem(keys.activeList);
                localStorage.removeItem(keys.active);
            }
            if (customChallengeServerChallenge?.id === String(challengeId)) {
                customChallengeServerChallenge = null;
            }
        }

        function openCreateChallengeModal() {
            const modal = document.getElementById('custom-challenge-modal');
            if (modal) modal.classList.remove('hidden');
            populateCustomChallengeGames();
            selectCustomChallengeStake(customChallengeServerChallenge?.stake || 1000);
            const status = document.getElementById('custom-challenge-status');
            if (status) status.textContent = '';
        }

        function closeCreateChallengeModal() {
            document.getElementById('custom-challenge-modal')?.classList.add('hidden');
        }

        function populateCustomChallengeGames() {
            const select = document.getElementById('custom-challenge-game-select');
            if (!select) return;
            select.innerHTML = GAME_CATALOG.filter(game => game.supportsStake !== false)
                .map(g => `<option value="${g.id}">${g.title} (${g.category})</option>`).join('');
            if (customChallengeServerChallenge?.gameId) {
                select.value = customChallengeServerChallenge.gameId;
            } else if (selectedGameId) {
                select.value = selectedGameId;
            }
            customChallengeGameId = select.value;
            select.onchange = (e) => {
                customChallengeGameId = e.target.value;
                updateCustomChallengeLink();
            };
        }

        function selectCustomChallengeStake(amount) {
            const input = document.getElementById('custom-challenge-stake-input');
            const stake = Number(amount);
            const valid = isValidStakeAmount(stake);
            customChallengeSelectedStake = valid ? stake : NaN;
            if (input && input.value !== String(amount)) input.value = amount;
            const payout = valid ? Math.floor(stake * 2 * (1 - RAKE_PERCENT / 100)) : 0;
            const payoutEl = document.getElementById('custom-challenge-payout');
            if (payoutEl) payoutEl.textContent = valid ? payout.toLocaleString() : '—';

            const status = document.getElementById('custom-challenge-status');
            if (status) {
                if (!valid) {
                    setCustomChallengeStatus(`Enter a whole-naira amount from ₦${MIN_STAKE.toLocaleString()} to ₦${MAX_STAKE.toLocaleString()}.`);
                } else {
                    status.textContent = '';
                    status.classList.remove('text-rose-300');
                }
            }
            updateCustomChallengeLink();
        }

        function buildChallengePayload() {
            const challenge = customChallengeServerChallenge;
            if (!challenge || challenge.gameId !== customChallengeGameId
                || challenge.stake !== customChallengeSelectedStake) return null;
            const game = GAME_CATALOG.find(g => g.id === challenge.gameId);
            if (!game) return null;
            return {
                id: challenge.id,
                challengeId: challenge.id,
                hostName: activeUser.name || 'A Gamer',
                gameId: game.id,
                gameTitle: game.title,
                stake: challenge.stake,
                payout: challenge.payou
            };
        }

        function encodeChallengePayload(payload) {
            const bytes = new TextEncoder().encode(JSON.stringify(payload));
            let binary = '';
            for (let offset = 0; offset < bytes.length; offset += 0x8000) {
                binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
            }
            return btoa(binary);
        }

        function decodeChallengePayload(encoded) {
            const binary = atob(decodeURIComponent(encoded));
            const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
            return JSON.parse(new TextDecoder().decode(bytes));
        }

        function getChallengeUrl(payload) {
            const origin = (window.location.origin && window.location.origin !== 'null') ? window.location.origin : window.location.href.split('?')[0];
            const path = window.location.pathname || '';
            const encoded = encodeURIComponent(encodeChallengePayload(payload));
            return `${origin}${path}?challenge=${encoded}`;
        }

        function updateCustomChallengeLink() {
            const input = document.getElementById('custom-challenge-link-input');
            if (!input) return;
            const payload = buildChallengePayload();
            input.value = payload ? getChallengeUrl(payload) : '';
        }

        function setCustomChallengeStatus(message, isError = true) {
            const status = document.getElementById('custom-challenge-status');
            if (!status) return;
            status.textContent = message;
            status.classList.toggle('text-rose-300', isError);
            status.classList.toggle('text-emerald-300', !isError);
        }

        async function ensureCustomChallengeOpened() {
            if (customChallengeInProgress) throw new Error('Your challenge request is already being processed.');
            if (activeUser.isGuest || !activeUser.id) throw new Error('Please log in to create a real-money challenge.');

            const storageKeys = getCustomChallengeStorageKeys();
            const client = getSupabaseAuthClient();
            if (!client) throw new Error('Could not reach the server. Check your connection and try again.');

            const gameId = customChallengeGameId;
            const stake = customChallengeSelectedStake;
            const pendingKey = `${storageKeys.pendingPrefix}${encodeURIComponent(gameId)}:${stake}`;
            customChallengeGameId = gameId;
            const gameSelect = document.getElementById('custom-challenge-game-select');
            if (gameSelect) gameSelect.value = gameId;

            const storedChallengeIds = getStoredCustomChallengeIds(storageKeys);
            if (storedChallengeIds.length) {
                const { data, error } = await client
                    .from('stake_challenges')
                    .select('id, game_id, stake, payout, status, settled_at, refund_amount, opponent_id')
                    .in('id', storedChallengeIds)
                    .eq('user_id', activeUser.id)
                    .order('created_at', { ascending: false });
                if (error) throw error;
                const activeChallenges = (data || []).filter(challenge =>
                    !challenge.settled_at
                    && challenge.status !== 'cancelled'
                    && challenge.refund_amount == null
                );
                const existing = activeChallenges.find(challenge =>
                    challenge.game_id === gameId
                    && Number(challenge.stake) === stake
                    && !challenge.opponent_id
                );
                const activeIds = activeChallenges.map(challenge => String(challenge.id));
                if (activeIds.length) {
                    localStorage.setItem(storageKeys.activeList, JSON.stringify(activeIds));
                    const currentActiveId = localStorage.getItem(storageKeys.active);
                    if (!activeIds.includes(currentActiveId)) {
                        localStorage.setItem(storageKeys.active, activeIds[0]);
                    }
                } else {
                    localStorage.removeItem(storageKeys.activeList);
                    localStorage.removeItem(storageKeys.active);
                }
                if (existing) {
                    const saved = {
                        id: String(existing.id),
                        gameId: existing.game_id,
                        stake: Number(existing.stake),
                        payout: Number(existing.payout),
                        opponentId: existing.opponent_id || null
                    };
                    customChallengeServerChallenge = saved;
                    localStorage.setItem(storageKeys.active, saved.id);
                    const { error: queueError } = await runWithFreshSupabaseSession(client, () => client.rpc('claim_duel_opponent', {
                        p_challenge_id: saved.id
                    }));
                    if (queueError) throw queueError;
                    if (typeof window.loadPendingBets === 'function') window.loadPendingBets();
                    await refreshWalletFromServer();
                    return saved;
                }
            }

            if (!isValidStakeAmount(stake)) {
                throw new Error(`Enter a whole-naira stake from ₦${MIN_STAKE.toLocaleString()} to ₦${MAX_STAKE.toLocaleString()}.`);
            }
            if (!GAME_CATALOG.some(game => game.id === gameId && game.supportsStake !== false)) {
                throw new Error('Stake challenges are not available for this game.');
            }
            const game = GAME_CATALOG.find(candidate => candidate.id === gameId);
            if (!confirm(`Create a ${game.title} challenge for ₦${stake.toLocaleString()}? This will debit and lock your stake.`)) {
                return null;
            }

            customChallengeInProgress = true;
            try {
                const request = getOrCreateStakeOpenRequest(pendingKey, gameId, stake);
                const { data, error } = await runWithFreshSupabaseSession(client, () => client.rpc('open_duel_once', {
                    p_game_id: gameId,
                    p_stake: stake,
                    p_request_id: request.requestId
                }));
                if (error) throw error;

                const balance = Number(data?.balance);
                const payout = Number(data?.payout);
                const confirmedStake = Number(data?.stake);
                const confirmedGameId = String(data?.game_id || '');
                if (!data?.challenge_id || !Number.isFinite(balance) || !Number.isFinite(payout)
                    || confirmedStake !== stake || confirmedGameId !== gameId) {
                    throw new Error('The server did not return a complete challenge confirmation. Retry to safely check its status.');
                }

                const opened = {
                    id: String(data.challenge_id),
                    gameId: confirmedGameId,
                    stake: confirmedStake,
                    payout,
                    opponentId: data.opponent_id || null
                };
                rememberCustomChallenge(storageKeys, opened.id);
                localStorage.removeItem(pendingKey);
                customChallengeServerChallenge = opened;
                userWalletBalance = balance;
                updateWalletDisplay();
                updateCustomChallengeLink();
                renderActiveChallenges();

                const { error: claimError } = await runWithFreshSupabaseSession(client, () => client.rpc('claim_duel_opponent', {
                    p_challenge_id: opened.id
                }));
                if (claimError) {
                    throw new Error(`Challenge was created but could not be published to Open 1v1 Challenges: ${claimError.message}`);
                }
                if (typeof window.loadPendingBets === 'function') await window.loadPendingBets();
                return opened;
            } finally {
                customChallengeInProgress = false;
            }
        }

        async function copyCustomChallengeLink() {
            const input = document.getElementById('custom-challenge-link-input');
            if (!input) return;
            try {
                const challenge = await ensureCustomChallengeOpened();
                if (!challenge) return;
                const payload = buildChallengePayload();
                input.value = getChallengeUrl(payload);
                try {
                    await navigator.clipboard.writeText(input.value);
                } catch (clipboardError) {
                    input.focus();
                    input.select();
                    if (!document.execCommand('copy')) throw clipboardError;
                }
                const btnText = document.getElementById('custom-copy-btn-text');
                if (btnText) {
                    btnText.textContent = 'Copied!';
                    setTimeout(() => { if (btnText) btnText.textContent = 'Copy'; }, 2500);
                }
                setCustomChallengeStatus('Challenge created. Your stake is locked while it waits for an opponent.', false);
            } catch (error) {
                setCustomChallengeStatus(error?.message || 'Could not create or copy the challenge link.');
                console.warn('Could not copy challenge link:', error);
            }
        }

        async function shareChallengeWhatsApp() {
            const input = document.getElementById('custom-challenge-link-input');
            const popup = window.open('about:blank', '_blank');
            try {
                const challenge = await ensureCustomChallengeOpened();
                if (!challenge || !input) {
                    popup?.close();
                    return;
                }
                const link = getChallengeUrl(buildChallengePayload());
                input.value = link;
                const game = GAME_CATALOG.find(g => g.id === challenge.gameId)?.title || 'OddZone';
                const text = encodeURIComponent(`🎮 I challenge you to a 2-minute 1v1 duel on ${game}! Stake: ₦${challenge.stake.toLocaleString()}. Click the link to accept and play: ${link}`);
                const shareUrl = `https://wa.me/?text=${text}`;
                if (popup) {
                    popup.location.assign(shareUrl);
                    setCustomChallengeStatus('Challenge created. Your stake is locked while it waits for an opponent.', false);
                } else {
                    setCustomChallengeStatus('Popup blocked. Copy the challenge link instead.');
                }
            } catch (error) {
                popup?.close();
                setCustomChallengeStatus(error?.message || 'Could not create the challenge link.');
            }
        }

        async function shareChallengeTelegram() {
            const input = document.getElementById('custom-challenge-link-input');
            const popup = window.open('about:blank', '_blank');
            try {
                const challenge = await ensureCustomChallengeOpened();
                if (!challenge || !input) {
                    popup?.close();
                    return;
                }
                const link = getChallengeUrl(buildChallengePayload());
                input.value = link;
                const game = GAME_CATALOG.find(g => g.id === challenge.gameId)?.title || 'OddZone';
                const text = encodeURIComponent(`🎮 I challenge you to a 2-minute 1v1 duel on ${game}! Stake: ₦${challenge.stake.toLocaleString()}.`);
                const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${text}`;
                if (popup) {
                    popup.location.assign(shareUrl);
                    setCustomChallengeStatus('Challenge created. Your stake is locked while it waits for an opponent.', false);
                } else {
                    setCustomChallengeStatus('Popup blocked. Copy the challenge link instead.');
                }
            } catch (error) {
                popup?.close();
                setCustomChallengeStatus(error?.message || 'Could not create the challenge link.');
            }
        }

        async function startHostChallengeRun() {
            try {
                const challenge = await ensureCustomChallengeOpened();
                if (!challenge) return;
                const game = GAME_CATALOG.find(candidate => candidate.id === challenge.gameId);
                selectedGameId = challenge.gameId;
                selectedGameTitle = game?.title || challenge.gameId;
                selectedGameUrl = game?.path || '';
                selectStakeAmount(challenge.stake);
                activeStakeChallenge = {
                    id: challenge.id,
                    gameId: challenge.gameId,
                    gameTitle: selectedGameTitle,
                    stake: challenge.stake,
                    payout: challenge.payout,
                    status: 'queued',
                    opponentId: challenge.opponentId
                };
                closeCreateChallengeModal();
                beginDuelSearch(activeStakeChallenge);
            } catch (error) {
                setCustomChallengeStatus(error?.message || 'Could not start the challenge.');
            }
        }

        let pendingAcceptedChallenge = null;

        function isChallengeUnavailableError(error) {
            return /challenge.*(?:no longer available|just accepted|already accepted|not available|inactive)|(?:no longer available|just accepted).*challenge/i
                .test(String(error?.message || error || ''));
        }

        async function showChallengeAcceptance(challengeId) {
            if (!challengeId) throw new Error('This invite has no server-backed challenge. Ask the host to create a new challenge.');
            const client = getSupabaseAuthClient();
            if (!client) throw new Error('Could not reach the server to verify this challenge.');
            const { data, error } = await client.rpc('get_duel_challenge', {
                p_challenge_id: String(challengeId)
            });
            if (error) throw error;
            if (!data || !['playing', 'queued'].includes(data.status)
                || data.settled_at || data.refund_amount != null || data.opponent_id) {
                if (typeof window.loadPendingBets === 'function') {
                    window.loadPendingBets('That challenge was already accepted or closed. The list is up to date.');
                }
                throw new Error('That challenge was already accepted or closed. Check Open 1v1 Challenges for current matches.');
            }
            if (data.user_id === activeUser.id) throw new Error('You cannot accept your own challenge.');

            const game = GAME_CATALOG.find(candidate => candidate.id === data.game_id);
            if (!game) throw new Error('This challenge uses a game that is not available in this app.');
            const host = await fetchOpponentProfile(data.user_id);
            pendingAcceptedChallenge = {
                challengeId: String(data.id),
                hostName: host.name,
                gameId: data.game_id,
                gameTitle: game.title,
                stake: Number(data.stake),
                payout: Number(data.payout)
            };

            const hostEl = document.getElementById('accept-host-name');
            const gameEl = document.getElementById('accept-game-title');
            const stakeEl = document.getElementById('accept-stake-amount');
            const payoutEl = document.getElementById('accept-payout-amount');
            const errEl = document.getElementById('accept-challenge-err');
            const modal = document.getElementById('custom-challenge-accept-modal');
            if (hostEl) hostEl.textContent = pendingAcceptedChallenge.hostName;
            if (gameEl) gameEl.textContent = pendingAcceptedChallenge.gameTitle;
            if (stakeEl) stakeEl.textContent = `₦${pendingAcceptedChallenge.stake.toLocaleString()}`;
            if (payoutEl) payoutEl.textContent = `₦${pendingAcceptedChallenge.payout.toLocaleString()}`;
            if (errEl) errEl.textContent = '';
            if (modal) modal.classList.remove('hidden');
        }

        async function checkUrlForCustomChallenge() {
            try {
                const params = new URLSearchParams(window.location.search);
                const rawParam = params.get('challenge');
                if (!rawParam) return;
                const payload = decodeChallengePayload(rawParam);
                await showChallengeAcceptance(payload?.challengeId);
            } catch (e) {
                console.warn('Custom challenge URL parse error:', e);
                const errEl = document.getElementById('accept-challenge-err');
                const modal = document.getElementById('custom-challenge-accept-modal');
                const unavailable = isChallengeUnavailableError(e);
                if (errEl) errEl.textContent = unavailable
                    ? 'That challenge was already accepted or closed. Check Open 1v1 Challenges for current matches.'
                    : e?.message || 'Could not verify this challenge.';
                if (modal) modal.classList.remove('hidden');
                if (unavailable && typeof window.loadPendingBets === 'function') window.loadPendingBets();
            }
        }

        function closeAcceptChallengeModal() {
            document.getElementById('custom-challenge-accept-modal')?.classList.add('hidden');
            pendingAcceptedChallenge = null;
        }

        async function confirmAcceptCustomChallenge() {
            if (!pendingAcceptedChallenge) return;
            const errEl = document.getElementById('accept-challenge-err');
            if (errEl) errEl.textContent = '';

            if (activeUser.isGuest || !activeUser.id) {
                if (errEl) errEl.textContent = 'Please log in to accept this stake match.';
                return;
            }
            try {
                await acceptStakeChallenge(pendingAcceptedChallenge.challengeId);
                closeAcceptChallengeModal();
            } catch (error) {
                console.warn('Challenge acceptance failed:', error);
                if (isChallengeUnavailableError(error)) {
                    closeAcceptChallengeModal();
                    if (typeof window.loadPendingBets === 'function') {
                        await window.loadPendingBets('That challenge was already accepted or closed. The list is up to date.');
                    }
                    return;
                }
                if (errEl) errEl.textContent = error?.message || 'Could not accept this challenge. Retry to safely check its status.';
            }
        }



        // ── PROFILE PHOTO UPLOAD & AVATAR SYSTEM ────────────────────────────
        function handleProfilePhotoUpload(event) {
            const file = event.target.files?.[0];
            if (!file) return;
            // Reset input so same file can be picked again
            event.target.value = '';
            if (!file.type.startsWith('image/')) {
                alert('Please select a valid image file.');
                return;
            }
            // Read & compress to avoid localStorage freeze
            const reader = new FileReader();
            reader.onload = function(ev) {
                const img = new Image();
                img.onload = async function() {
                    try {
                        // Resize to max 200×200 for avatar storage
                        const MAX_SIZE = 200;
                        const canvas = document.createElement('canvas');
                        const ratio = Math.min(MAX_SIZE / img.width, MAX_SIZE / img.height);
                        canvas.width  = Math.round(img.width  * ratio);
                        canvas.height = Math.round(img.height * ratio);
                        const ctx = canvas.getContext('2d');
                        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                        const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.75);
                        const photoKey = profilePhotoStorageKey();
                        try {
                            localStorage.setItem(photoKey, compressedDataUrl);
                        } catch (storageErr) {
                            // localStorage full — store in sessionStorage as fallback
                            sessionStorage.setItem(photoKey, compressedDataUrl);
                        }
                        activeUser.photo = compressedDataUrl;
                        saveCurrentUserSession(activeUser);
                        const client = getSupabaseAuthClient();
                        if (client && activeUser.id) {
                            const { error } = await client.from('profiles')
                                .update({ avatar_url: compressedDataUrl })
                                .eq('id', activeUser.id);
                            if (error) {
                                console.warn('Could not sync profile photo to the account:', error);
                                alert('Your photo was saved on this device, but could not sync to your account. Check your connection and try again.');
                            }
                        }
                        updateUserAvatarsUI();
                        renderHomeFeed();
                    } catch (err) {
                        console.warn('Profile photo processing error:', err);
                        alert('Could not process image. Please try a different photo.');
                    }
                };
                img.onerror = function() { alert('Could not load the selected image. Please try another.'); };
                img.src = ev.target.result;
            };
            reader.onerror = function() { alert('Could not read the file. Please try again.'); };
            reader.readAsDataURL(file);
        }


        function updateUserAvatarsUI() {
            const photo = getProfilePhoto();
            const initials = (activeUser.name || 'OZ').substring(0, 2).toUpperCase();

            const profileInitial = document.getElementById('profile-initial');
            if (profileInitial) {
                if (photo) {
                    profileInitial.style.backgroundImage = `url("${photo}")`;
                    profileInitial.innerHTML = '';
                } else {
                    profileInitial.style.backgroundImage = 'none';
                    profileInitial.innerHTML = `<span>${initials}</span>`;
                }
            }

            const topInitial = document.getElementById('user-avatar-initial');
            if (topInitial) {
                if (photo) {
                    topInitial.style.backgroundImage = `url("${photo}")`;
                    topInitial.style.backgroundSize = 'cover';
                    topInitial.style.backgroundPosition = 'center';
                    topInitial.textContent = '';
                } else {
                    topInitial.style.backgroundImage = 'none';
                    topInitial.textContent = initials;
                }
            }

            document.querySelectorAll('.feed-user-avatar-current').forEach(el => {
                if (photo) {
                    el.style.backgroundImage = `url("${photo}")`;
                    el.textContent = '';
                } else {
                    el.style.backgroundImage = 'none';
                    el.textContent = initials;
                }
            });
        }

        // ── DYNAMIC PLAYER LEVEL SYSTEM (LVL 1 - 12) ─────────────────────────
        const LEVEL_TIERS = [
            { level: 1, title: 'Arena Rookie', minXp: 0, maxXp: 500 },
            { level: 2, title: 'Challenger', minXp: 501, maxXp: 1200 },
            { level: 3, title: 'Contender', minXp: 1201, maxXp: 2200 },
            { level: 4, title: 'Fighter', minXp: 2201, maxXp: 3500 },
            { level: 5, title: 'Arena Veteran', minXp: 3501, maxXp: 5200 },
            { level: 6, title: 'Arena Duelist', minXp: 5201, maxXp: 7500 },
            { level: 7, title: 'Elite Duelist', minXp: 7501, maxXp: 10500 },
            { level: 8, title: 'Arena Master', minXp: 10501, maxXp: 14500 },
            { level: 9, title: 'Grandmaster', minXp: 14501, maxXp: 20000 },
            { level: 10, title: 'Arena Champion', minXp: 20001, maxXp: 28000 },
            { level: 11, title: 'Arena Legend', minXp: 28001, maxXp: 40000 },
            { level: 12, title: 'Arena Sovereign', minXp: 40001, maxXp: 60000 }
        ];

        function getUserLevelData(user = activeUser) {
            const scores = readPracticeScores().filter(result =>
                !result.playerEmail || result.playerEmail.toLowerCase() === (user.email || '').toLowerCase()
            );
            const trialsCount = scores.length;
            const highestScore = scores.reduce((max, s) => Math.max(max, Number(s.score || 0)), 0);
            const txs = JSON.parse(localStorage.getItem(STORAGE_KEYS.transactions) || '[]');
            const winsCount = txs.filter(t => (t.title || '').includes('Win')).length;

            const xp = (trialsCount * 140) + Math.floor(highestScore * 2.2) + (winsCount * 500);

            let tier = LEVEL_TIERS[0];
            for (const t of LEVEL_TIERS) {
                if (xp >= t.minXp) {
                    tier = t;
                }
            }

            const range = Math.max(1, tier.maxXp - tier.minXp);
            const currentInRange = Math.max(0, xp - tier.minXp);
            const pct = Math.min(100, Math.max(10, Math.floor((currentInRange / range) * 100)));

            return {
                level: tier.level,
                title: tier.title,
                xp: xp,
                maxXp: tier.maxXp,
                percent: pct
            };
        }

        function updateProfileLevelUI() {
            const data = getUserLevelData();
            activeUser.level = data.level;
            const badgeEl = document.getElementById('profile-level-badge');
            const titleEl = document.getElementById('profile-rank-title');
            const xpText = document.getElementById('profile-xp-text');
            const xpBar = document.getElementById('profile-xp-bar');

            if (badgeEl) badgeEl.textContent = `LVL ${data.level}`;
            if (titleEl) titleEl.textContent = `${data.title.toUpperCase()} · TIER ${Math.min(12, Math.ceil(data.level / 3))}`;
            if (xpText) xpText.textContent = `${data.xp.toLocaleString()} / ${data.maxXp.toLocaleString()} XP`;
            if (xpBar) xpBar.style.width = `${data.percent}%`;
        }

        // ── LIVE ANONYMOUS WITHDRAWAL TICKER (auto-rotating) ─────────────────
        const ANONYMOUS_WITHDRAWALS = [
            { name: 'E**** O.',    amount: 25000, bank: 'OPay',        time: 'Just now' },
            { name: 'B***** K.',   amount: 15000, bank: 'PalmPay',     time: '20s ago' },
            { name: 'T**** A.',    amount: 40000, bank: 'GTBank',      time: '45s ago' },
            { name: 'A**** S.',    amount: 18500, bank: 'Kuda',        time: '1m ago' },
            { name: 'C****** E.',  amount: 60000, bank: 'Moniepoint',  time: '2m ago' },
            { name: 'I****** B.',  amount: 32000, bank: 'Access Bank', time: '3m ago' },
            { name: 'N**** D.',    amount: 20000, bank: 'Zenith Bank', time: '5m ago' },
            { name: 'F*** Y.',     amount: 12000, bank: 'First Bank',  time: '7m ago' },
            { name: 'K****** M.',  amount: 50000, bank: 'OPay',        time: '9m ago' },
            { name: 'F***** Z.',   amount: 27500, bank: 'PalmPay',     time: '12m ago' },
            { name: 'D**** I.',    amount: 35000, bank: 'UBA',         time: '14m ago' },
            { name: 'O***** A.',   amount: 22000, bank: 'Moniepoint',  time: '17m ago' },
        ];

        let withdrawalTickerIdx = 0;
        let withdrawalTickerInterval = null;

        function maskWithdrawalName(fullName) {
            // Already masked in the array, but apply as-is
            return fullName;
        }

        function renderWithdrawalTicker() {
            const container = document.getElementById('home-withdrawal-ticker');
            if (!container) return;

            function showSlice(startIdx) {
                const slice = [];
                for (let i = 0; i < 3; i++) {
                    slice.push(ANONYMOUS_WITHDRAWALS[(startIdx + i) % ANONYMOUS_WITHDRAWALS.length]);
                }
                container.innerHTML = slice.map((item, sliceI) => `
                    <div class="flex items-center justify-between text-[11px] p-2.5 rounded-xl bg-black/30 border border-emerald-500/10 transition-all duration-500">
                        <div class="flex items-center gap-2">
                            <span class="relative flex h-2 w-2">
                                <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                                <span class="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                            </span>
                            <span class="font-bold text-slate-200">${item.name}</span>
                            <span class="text-[10px] text-slate-400">withdrew via ${item.bank}</span>
                        </div>
                        <div class="text-right">
                            <span class="font-extrabold text-emerald-300">₦${item.amount.toLocaleString()}</span>
                            <span class="text-[9px] text-slate-500 ml-1.5">${item.time}</span>
                        </div>
                    </div>
                `).join('');
            }

            showSlice(withdrawalTickerIdx);

            // Clear any existing auto-rotate
            if (withdrawalTickerInterval) clearInterval(withdrawalTickerInterval);
            withdrawalTickerInterval = setInterval(() => {
                withdrawalTickerIdx = (withdrawalTickerIdx + 1) % ANONYMOUS_WITHDRAWALS.length;
                showSlice(withdrawalTickerIdx);
            }, 4000);
        }


        // ── FACEBOOK-STYLE SOCIAL ARENA FEED (FYP) ───────────────────────────
        const LEGACY_DEMO_FEED_POST_IDS = new Set(['post-1', 'post-2', 'post-3', 'post-4']);
        const REMOVED_GAME_IDS = new Set(['star-shooter-3d', 'neon-serpent']);
        const REMOVED_GAME_TITLES = new Set(['star shooter 3d', 'neon serpent']);
        const FEED_LIKES_RESET_KEY = 'oddzone-feed-likes-reset-v1';
        window.getLegacyDemoFeedPostIds = () => Array.from(LEGACY_DEMO_FEED_POST_IDS);

        function isRemovedGameDuelPost(post) {
            if (post?.type !== 'duel') return false;
            const gameId = String(post.gameId || post.game_id || '').toLowerCase();
            const gameTitle = String(post.gameTitle || post.game_title || '').trim().toLowerCase();
            const content = String(post.content || '');
            return REMOVED_GAME_IDS.has(gameId)
                || REMOVED_GAME_TITLES.has(gameTitle)
                || /open 1v1 challenge on (star shooter 3d|neon serpent)\b/i.test(content);
        }

        function getSocialFeedPosts() {
            try {
                const stored = JSON.parse(localStorage.getItem('oddzone-social-feed') || 'null');
                if (!Array.isArray(stored)) return [];
                const posts = stored.filter(post => post
                    && !LEGACY_DEMO_FEED_POST_IDS.has(post.id)
                    && !isRemovedGameDuelPost(post));
                const resetCachedLikes = localStorage.getItem(FEED_LIKES_RESET_KEY) !== '1';
                if (resetCachedLikes) {
                    posts.forEach(post => {
                        post.likes = 0;
                        post.likedByMe = false;
                    });
                    localStorage.setItem(FEED_LIKES_RESET_KEY, '1');
                }
                if (posts.length !== stored.length || resetCachedLikes) saveSocialFeedPosts(posts);
                return posts;
            } catch (e) {}
            return [];
        }

        function saveSocialFeedPosts(posts) {
            localStorage.setItem('oddzone-social-feed', JSON.stringify(posts));
        }

        let feedFollowedUserIds = new Set();
        let feedFollowedForUserId = null;
        let feedPublishInProgress = false;
        const feedLikeInProgress = new Set();
        let feedProfileReturnFocus = null;

        function escapeFeedAttribute(value) {
            return String(value == null ? '' : value)
                .replace(/&/g, '&amp;')
                .replace(/"/g, '&quot;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;');
        }

        function getFeedProfileModal() {
            let modal = document.getElementById('feed-user-profile-modal');
            if (modal) return modal;
            modal = document.createElement('div');
            modal.id = 'feed-user-profile-modal';
            modal.className = 'fixed inset-0 z-[90] hidden bg-darkBg';
            modal.innerHTML = `
                <section role="dialog" aria-modal="true" aria-labelledby="feed-user-profile-name" class="mx-auto h-full w-full max-w-lg overflow-y-auto bg-cardBg">
                    <header class="sticky top-0 z-10 flex items-center gap-3 border-b border-white/10 bg-[#100c1b]/95 px-4 py-3 backdrop-blur-md">
                        <button type="button" data-profile-close class="flex h-10 items-center gap-2 rounded-xl px-2 text-sm font-bold text-white hover:bg-white/10" aria-label="Back to feed">
                            <i class="fa-solid fa-arrow-left"></i><span>Back</span>
                        </button>
                        <h2 class="text-sm font-extrabold text-white">Player profile</h2>
                    </header>
                    <div class="p-5">
                    <div class="flex items-start justify-between gap-3">
                        <div class="flex min-w-0 items-center gap-3">
                            <div class="h-14 w-14 shrink-0 overflow-hidden rounded-2xl bg-gradient-to-br from-pink-500 to-cyan-400 p-0.5">
                                <div class="feed-profile-avatar-fallback flex h-full w-full items-center justify-center overflow-hidden rounded-[14px] bg-[#0c0818] text-sm font-black text-white">OZ</div>
                            </div>
                            <div class="min-w-0">
                                <h2 id="feed-user-profile-name" class="truncate text-base font-extrabold text-white">Player</h2>
                                <p id="feed-user-profile-level" class="mt-0.5 text-[11px] text-slate-400">OddZone player</p>
                            </div>
                        </div>
                    </div>
                    <div class="mt-4 grid grid-cols-2 gap-2">
                        <div class="rounded-xl border border-white/5 bg-black/20 p-3 text-center">
                            <strong id="feed-profile-post-count" class="block text-sm text-white">0</strong>
                            <span class="text-[10px] text-slate-400">Posts</span>
                        </div>
                        <div class="rounded-xl border border-white/5 bg-black/20 p-3 text-center">
                            <strong id="feed-profile-follower-count" class="block text-sm text-white">0</strong>
                            <span class="text-[10px] text-slate-400">Followers</span>
                        </div>
                    </div>
                    <button type="button" data-profile-follow class="mt-3 w-full rounded-xl bg-cyan-500/20 py-2.5 text-xs font-bold text-cyan-200 hover:bg-cyan-500/30">+ Follow</button>
                    <p id="feed-profile-status" class="mt-2 text-center text-[11px] text-slate-400" role="status"></p>
                    <h3 class="mb-2 mt-5 text-[11px] font-bold uppercase tracking-wide text-slate-300">Recent posts</h3>
                    <div id="feed-profile-posts" class="space-y-2"></div>
                    </div>
                </section>`;
            modal.addEventListener('click', event => {
                if (event.target.closest('[data-profile-close]')) closeFeedUserProfile();
                if (event.target.closest('[data-profile-follow]')) {
                    toggleFollowUser(modal.dataset.userId, modal.dataset.userName);
                }
            });
            document.addEventListener('keydown', event => {
                if (event.key === 'Escape' && !modal.classList.contains('hidden')) closeFeedUserProfile();
            });
            document.body.appendChild(modal);
            return modal;
        }

        function closeFeedUserProfile() {
            const modal = document.getElementById('feed-user-profile-modal');
            if (!modal) return;
            modal.classList.add('hidden');
            if (feedProfileReturnFocus instanceof HTMLElement) feedProfileReturnFocus.focus();
        }

        async function openFeedUserProfile(userId, name, photo, level, title) {
            if (!userId) return;
            const modal = getFeedProfileModal();
            if (document.activeElement instanceof HTMLElement) feedProfileReturnFocus = document.activeElement;
            modal.dataset.userId = userId;
            modal.dataset.userName = name || 'Player';
            modal.classList.remove('hidden');
            modal.querySelector('[data-profile-close]')?.focus();
            document.getElementById('feed-user-profile-name').textContent = name || 'Player';
            document.getElementById('feed-user-profile-level').textContent = `LVL ${Number(level) || 1} · ${title || 'Duelist'}`;
            document.getElementById('feed-profile-status').textContent = 'Loading profile…';
            document.getElementById('feed-profile-post-count').textContent = '0';
            document.getElementById('feed-profile-follower-count').textContent = '0';
            document.getElementById('feed-profile-posts').replaceChildren();
            const avatar = modal.querySelector('.feed-profile-avatar-fallback');
            avatar.textContent = (name || 'OZ').slice(0, 2).toUpperCase();
            avatar.style.backgroundImage = '';
            if (photo) {
                try {
                    const url = new URL(photo, window.location.href);
                    if (url.protocol === 'https:' || url.protocol === 'http:') {
                        avatar.style.backgroundImage = `url("${url.href.replace(/"/g, '%22')}")`;
                        avatar.style.backgroundSize = 'cover';
                        avatar.textContent = '';
                    }
                } catch (error) { /* Use initials for invalid avatar URLs. */ }
            }

            if (activeUser.id && !activeUser.isGuest) {
                try {
                    await loadFeedFollowedUsers();
                } catch (error) {
                    console.warn('Could not load followed players:', error);
                }
            }
            const followButton = modal.querySelector('[data-profile-follow]');
            const isSelf = userId === activeUser.id;
            followButton.classList.toggle('hidden', isSelf);
            followButton.textContent = feedFollowedUserIds.has(userId) ? 'Following · Unfollow' : '+ Follow';
            if (!activeUser.id || activeUser.isGuest) {
                document.getElementById('feed-profile-status').textContent = 'Sign in to follow players.';
            }

            const client = getSupabaseAuthClient();
            if (!client) {
                document.getElementById('feed-profile-status').textContent = 'Could not connect to load this profile.';
                return;
            }
            try {
                const [postsResult, followersResult] = await Promise.all([
                    client.from('feed_posts')
                        .select('id, author, author_level, author_title, content, type, created_at', { count: 'exact' })
                        .eq('user_id', userId)
                        .order('created_at', { ascending: false })
                        .limit(20),
                    client.from('user_follows')
                        .select('follower_id', { count: 'exact', head: true })
                        .eq('followed_id', userId)
                ]);
                if (postsResult.error) throw postsResult.error;
                if (followersResult.error) throw followersResult.error;
                const profilePosts = postsResult.data || [];
                document.getElementById('feed-profile-post-count').textContent = String(postsResult.count ?? profilePosts.length);
                document.getElementById('feed-profile-follower-count').textContent = String(followersResult.count || 0);
                const list = document.getElementById('feed-profile-posts');
                list.replaceChildren();
                if (!profilePosts.length) {
                    list.textContent = 'No posts yet.';
                } else {
                    profilePosts.forEach(post => {
                        const item = document.createElement('article');
                        item.className = 'rounded-xl border border-white/5 bg-black/20 p-3';
                        const postText = document.createElement('p');
                        postText.className = 'text-xs leading-5 text-slate-200';
                        postText.textContent = post.content || '';
                        const time = document.createElement('p');
                        time.className = 'mt-1 text-[10px] text-slate-500';
                        time.textContent = post.created_at ? new Date(post.created_at).toLocaleString() : 'Recent';
                        item.append(postText, time);
                        list.appendChild(item);
                    });
                }
                document.getElementById('feed-profile-status').textContent =
                    isSelf ? 'This is your profile.' : activeUser.isGuest ? 'Sign in to follow this player.' : '';
                followButton.textContent = feedFollowedUserIds.has(userId) ? 'Following · Unfollow' : '+ Follow';
            } catch (error) {
                console.error('Could not load player profile:', error);
                document.getElementById('feed-profile-status').textContent =
                    error?.message || 'Could not load this profile. Apply the social follows migration and try again.';
            }
        }

        async function loadFeedFollowedUsers() {
            if (!activeUser.id || activeUser.isGuest || feedFollowedForUserId === activeUser.id) return;
            const client = getSupabaseAuthClient();
            if (!client) return;
            const { data, error } = await client
                .from('user_follows')
                .select('followed_id')
                .eq('follower_id', activeUser.id);
            if (error) {
                console.warn('Could not load followed players:', error);
                return;
            }
            feedFollowedUserIds = new Set((data || []).map(row => row.followed_id));
            feedFollowedForUserId = activeUser.id;
            renderHomeFeed();
        }

        function renderHomeFeed() {
            const container = document.getElementById('home-feed-list');
            if (!container) return;
            const posts = getSocialFeedPosts().filter(post =>
                (post.isPublic !== false || post.userId === activeUser.id)
                && !isRemovedGameDuelPost(post)
            );
            const now = Date.now();

            // FYP Ranking: Recent posts appear at the top, weighted with LVL 1-12 boost and engagemen
            const rankedPosts = [...posts].sort((a, b) => {
                const ageHoursA = Math.max(0, (now - (a.timestamp || now)) / (1000 * 60 * 60));
                const ageHoursB = Math.max(0, (now - (b.timestamp || now)) / (1000 * 60 * 60));
                const recencyScoreA = 1000 / (1 + ageHoursA * 2);
                const recencyScoreB = 1000 / (1 + ageHoursB * 2);
                const fypScoreA = recencyScoreA + ((a.authorLevel || 1) * 15) + ((a.likes || 0) * 5);
                const fypScoreB = recencyScoreB + ((b.authorLevel || 1) * 15) + ((b.likes || 0) * 5);
                return fypScoreB - fypScoreA;
            });

            if (activeUser.id && !activeUser.isGuest && feedFollowedForUserId !== activeUser.id) {
                loadFeedFollowedUsers().catch(error => console.warn('Could not load followed players:', error));
            }

            if (container.dataset.profileActionsBound !== 'true') {
                container.dataset.profileActionsBound = 'true';
                container.addEventListener('click', event => {
                    const profileButton = event.target.closest('[data-profile-user-id]');
                    if (profileButton) {
                        openFeedUserProfile(
                            profileButton.dataset.profileUserId,
                            profileButton.dataset.profileName,
                            profileButton.dataset.profilePhoto,
                            profileButton.dataset.profileLevel,
                            profileButton.dataset.profileTitle
                        );
                        return;
                    }
                    const followButton = event.target.closest('[data-follow-user-id]');
                    if (followButton) {
                        toggleFollowUser(
                            followButton.dataset.followUserId,
                            followButton.dataset.followName
                        );
                    }
                });
            }

            if (!rankedPosts.length) {
                container.innerHTML = '<div class="rounded-2xl border border-white/10 bg-white/5 p-5 text-center"><p class="text-sm font-bold text-white">No community posts yet</p><p class="mt-1 text-xs text-slate-400">Be the first to share something with the arena.</p></div>';
                return;
            }

            container.innerHTML = rankedPosts.map(post => {
                const isMe = post.userId
                    ? post.userId === activeUser.id
                    : (post.author || '').toLowerCase() === (activeUser.name || '').toLowerCase();
                const isFollowing = Boolean(post.userId && feedFollowedUserIds.has(post.userId));
                const authorInitial = (post.author || 'OZ').substring(0, 2).toUpperCase();
                // A post can arrive via realtime at any moment, so the age is
                // recomputed here rather than trusting the label it was stored
                // with — otherwise a 5-minute-old post would read "Just now".
                const timeLabel = feedTimeLabel(post.timestamp, post.timeLabel);

                let attachmentHtml = '';
                if (post.type === 'duel') {
                    const stake = Number(post.stake) || 0;
                    const payload = {
                        id: 'FEED-' + post.id,
                        postId: post.id,
                        challengeId: post.challengeId,
                        hostName: post.author,
                        gameId: post.gameId || 'cave-runner',
                        gameTitle: post.gameTitle || '1v1 Duel',
                        stake,
                        payout: Math.floor(stake * 1.8),
                        isFeedDuel: true
                    };
                    const encodedStr = encodeURIComponent(encodeChallengePayload(payload));
                    if (post.challengeStatus === 'lost_by_forfeit') {
                        attachmentHtml = `
                            <div class="mt-2.5 rounded-2xl border border-rose-400/30 bg-rose-500/10 p-3 text-xs font-bold text-rose-200">
                                <i class="fa-solid fa-circle-xmark mr-1.5"></i>You lost — no score was submitted within 5 hours. Your score was recorded as 0.
                                <p class="mt-1 text-[10px] font-medium text-rose-200/70">This challenge post is now private and visible only to you.</p>
                            </div>
                        `;
                    } else if (post.challengeStatus === 'won_by_forfeit') {
                        attachmentHtml = `
                            <div class="mt-2.5 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-3 text-xs font-bold text-emerald-200">
                                <i class="fa-solid fa-trophy mr-1.5"></i>You won — your opponent did not submit a score within 5 hours.
                                <p class="mt-1 text-[10px] font-medium text-emerald-200/70">This completed challenge post is now private.</p>
                            </div>
                        `;
                    } else if (isMe) {
                        // Owner sees Cancel Challenge
                        attachmentHtml = `
                            <div class="mt-2.5 p-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 space-y-2">
                                <div class="flex items-center justify-between text-xs font-extrabold text-amber-300">
                                    <span><i class="fa-solid fa-swords mr-1.5"></i>${post.gameTitle || '1v1 Duel'}</span>
                                    <span class="text-white">Stake: ₦${stake.toLocaleString()}</span>
                                </div>
                                <div class="flex items-center gap-2 text-[10px] text-amber-200/70 py-1">
                                    <i class="fa-solid fa-clock-rotate-left"></i>
                                    <span>Your challenge is live — waiting for an opponent to accept</span>
                                </div>
                                <button type="button" onclick="cancelFeedChallenge('${post.id}')" class="w-full py-2 rounded-xl bg-white/10 hover:bg-rose-500/20 border border-rose-400/30 text-rose-300 font-bold text-xs transition flex items-center justify-center gap-1.5">
                                    <i class="fa-solid fa-xmark"></i>
                                    <span>Cancel Challenge</span>
                                </button>
                            </div>
                        `;
                    } else {
                        // Others see Accept button
                        attachmentHtml = `
                            <div class="mt-2.5 p-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 space-y-2">
                                <div class="flex items-center justify-between text-xs font-extrabold text-amber-300">
                                    <span><i class="fa-solid fa-swords mr-1.5"></i>${post.gameTitle || '1v1 Duel'}</span>
                                    <span class="text-white">Stake: ₦${stake.toLocaleString()}</span>
                                </div>
                                <button type="button" onclick="acceptFeedDuel('${encodedStr}')" class="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-[#1a0e00] font-black text-xs shadow-md shadow-orange-500/20 hover:brightness-110 transition flex items-center justify-center gap-1.5">
                                    <i class="fa-solid fa-gamepad"></i>
                                    <span>ACCEPT 1v1 DUEL (WIN ₦${Math.floor(stake * 1.8).toLocaleString()})</span>
                                </button>
                            </div>
                        `;
                    }
                } else if (post.type === 'win') {
                    attachmentHtml = `
                        <div class="mt-2.5 p-3 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 flex items-center justify-between">
                            <div class="flex items-center gap-2 text-emerald-300 text-xs font-extrabold">
                                <i class="fa-solid fa-circle-check text-sm"></i>
                                <span>${Number(post.amount) > 0 ? `₦${Number(post.amount).toLocaleString()} Bank Cashout Verified` : 'Cashout verified'}</span>
                            </div>
                            <span class="text-[9px] font-bold text-emerald-200 bg-emerald-400/20 px-2 py-0.5 rounded-full">INSTANT</span>
                        </div>
                    `;
                }

                return `
                    <div class="app-panel p-4 space-y-3 border border-white/10 hover:border-white/20 transition">
                        <!-- Post Header -->
                        <div class="flex items-center justify-between">
                            <div class="flex items-center gap-2.5 min-w-0">
                                <div class="w-10 h-10 rounded-2xl bg-gradient-to-br from-pink-500 via-brandPurple to-cyan-400 p-0.5 shrink-0 shadow-md">
                                    <div class="w-full h-full rounded-[14px] bg-[#0c0818] flex items-center justify-center font-black text-xs text-white overflow-hidden bg-cover bg-center" style="${post.authorPhoto ? `background-image:url('${post.authorPhoto}')` : ''}">
                                        ${post.authorPhoto ? '' : authorInitial}
                                    </div>
                                </div>
                                <div class="min-w-0">
                                    <div class="flex items-center gap-1.5">
                                        ${post.userId ? `
                                            <button type="button" data-profile-user-id="${post.userId}" data-profile-name="${escapeFeedAttribute(post.author)}" data-profile-photo="${escapeFeedAttribute(post.authorPhoto || '')}" data-profile-level="${Number(post.authorLevel || 1)}" data-profile-title="${escapeFeedAttribute(post.authorTitle || 'Duelist')}" class="font-extrabold text-xs text-white truncate hover:text-cyan-300 transition">${post.author}</button>
                                        ` : `<span class="font-extrabold text-xs text-white truncate">${post.author}</span>`}
                                        <span class="px-1.5 py-0.5 rounded-full bg-gradient-to-r from-amber-400 to-orange-500 text-[#1a0e00] text-[8px] font-black uppercase">LVL ${post.authorLevel || 1}</span>
                                    </div>
                                    <p class="text-[9px] text-slate-400">${post.authorTitle || 'Duelist'} · ${timeLabel}</p>
                                </div>
                            </div>
                            <div class="flex items-center gap-1.5">
                                ${!isMe && post.userId ? `
                                    <button type="button" data-follow-user-id="${post.userId}" data-follow-name="${escapeFeedAttribute(post.author)}" class="px-2.5 py-1 rounded-xl text-[10px] font-bold transition ${isFollowing ? 'bg-white/10 text-slate-300' : 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/30 hover:bg-cyan-500/30'}">
                                        ${isFollowing ? 'Following' : '+ Follow'}
                                    </button>
                                ` : ''}
                                ${isMe ? `
                                    <button type="button" onclick="deleteFeedPost('${post.id}')" title="Delete post" class="w-7 h-7 flex items-center justify-center rounded-xl bg-white/5 hover:bg-rose-500/20 text-slate-500 hover:text-rose-400 transition text-[11px]">
                                        <i class="fa-solid fa-trash-can"></i>
                                    </button>
                                ` : ''}
                            </div>
                        </div>

                        <!-- Post Body -->
                        <p class="text-xs text-slate-200 leading-5">${post.content}</p>
                        ${attachmentHtml}

                        <!-- Post Actions Footer -->
                        <div class="flex items-center justify-between pt-2 border-t border-white/5 text-[11px] text-slate-400">
                            <button type="button" onclick="likeFeedPost('${post.id}')" class="flex items-center gap-1.5 font-bold transition ${post.likedByMe ? 'text-pink-400' : 'hover:text-white'}">
                                <i class="fa-solid fa-heart ${post.likedByMe ? 'text-pink-500' : ''}"></i>
                                <span>${post.likes || 0}</span>
                            </button>
                            <span class="text-[10px] text-slate-500"><i class="fa-solid fa-chart-line mr-1"></i>FYP Boosted · LVL ${post.authorLevel}</span>
                        </div>
                    </div>
                `;
            }).join('');
        }

        async function cancelFeedChallenge(postId) {
            const post = getSocialFeedPosts().find(item => item.id === postId);
            const confirmation = post?.challengeId
                ? 'Cancel this challenge? The server refunds 80% of the locked stake, and the post will be removed.'
                : 'Remove this older challenge post? It is not connected to a server-locked stake.';
            if (!confirm(confirmation)) return;
            if (post?.challengeId) {
                const client = getSupabaseAuthClient();
                if (!client || !activeUser.id) {
                    alert('Log in and reconnect before cancelling this challenge.');
                    return;
                }
                try {
                    const { error } = await client.rpc('cancel_duel', {
                        p_challenge_id: String(post.challengeId)
                    });
                    if (error) throw error;
                    await refreshWalletFromServer();
                } catch (error) {
                    console.warn('Could not cancel feed challenge:', error);
                    alert(error?.message || 'The challenge could not be cancelled. It may already be paired; your stake has not been changed by this action.');
                    return;
                }
            }
            const posts = getSocialFeedPosts();
            const filtered = posts.filter(p => p.id !== postId);
            saveSocialFeedPosts(filtered);
            if (post?.challengeId) forgetCustomChallenge(String(post.challengeId));
            // Remove it for every other account too, not just this device.
            if (typeof deleteRemoteFeedPost === 'function') deleteRemoteFeedPost(postId);
            addInAppNotification('Challenge Cancelled', 'Your 1v1 challenge post has been removed.', 'info');
            renderHomeFeed();
        }

        function deleteFeedPost(postId) {
            const post = getSocialFeedPosts().find(item => item.id === postId);
            if (post?.type === 'duel') {
                cancelFeedChallenge(postId);
                return;
            }
            if (!confirm('Delete this post?')) return;
            const posts = getSocialFeedPosts();
            const filtered = posts.filter(p => p.id !== postId);
            saveSocialFeedPosts(filtered);
            if (typeof deleteRemoteFeedPost === 'function') deleteRemoteFeedPost(postId);
            renderHomeFeed();
        }



        function setFeedPostStatus(message, isError = false) {
            const status = document.getElementById('feed-post-status');
            if (!status) return;
            status.textContent = message;
            status.classList.toggle('hidden', !message);
            status.classList.toggle('text-rose-300', isError);
            status.classList.toggle('text-emerald-300', Boolean(message) && !isError);
        }

        // Keep the optimistic render responsive, but only keep the post locally
        // when Supabase confirms that it is available to other accounts.
        async function addPostToFeed(newPost) {
            if (typeof broadcastFeedPost !== 'function') {
                throw new Error('The shared feed service is unavailable. Refresh the page and try again.');
            }
            const posts = getSocialFeedPosts();
            posts.unshift(newPost);
            saveSocialFeedPosts(posts);
            renderHomeFeed();
            try {
                await broadcastFeedPost(newPost);
            } catch (error) {
                saveSocialFeedPosts(getSocialFeedPosts().filter(post => post.id !== newPost.id));
                renderHomeFeed();
                throw error;
            }
        }

        async function publishFeedPost() {
            const input = document.getElementById('feed-post-input');
            const text = (input?.value || '').trim();
            if (!text) {
                setFeedPostStatus('Please type something to post.', true);
                return;
            }
            if (feedPublishInProgress) return;
            feedPublishInProgress = true;
            const button = document.querySelector('#feed-post-input')?.closest('.app-panel')?.querySelector('button[onclick="publishFeedPost()"]');
            if (button) button.disabled = true;
            if (input) input.disabled = true;
            setFeedPostStatus('Publishing to the shared feed…');
            try {
                const userLvl = getUserLevelData();
                const photo = getProfilePhoto();
                if (input.dataset.feedDraftText !== text || !input.dataset.feedDraftId) {
                    input.dataset.feedDraftText = text;
                    input.dataset.feedDraftId = 'post-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
                }
                const newPost = {
                    id: input.dataset.feedDraftId,
                    userId: activeUser.id || null,
                    author: activeUser.name || 'Player_One',
                    authorLevel: userLvl.level,
                    authorTitle: userLvl.title,
                    authorPhoto: photo,
                    type: 'text',
                    content: text,
                    likes: 0,
                    likedByMe: false,
                    timestamp: Date.now(),
                    timeLabel: 'Just now'
                };
                await addPostToFeed(newPost);
                if (input) input.value = '';
                if (input) {
                    delete input.dataset.feedDraftText;
                    delete input.dataset.feedDraftId;
                }
                setFeedPostStatus('Post shared with other players.');
            } catch (error) {
                setFeedPostStatus(error?.message || 'The post could not be shared. Please try again.', true);
            } finally {
                feedPublishInProgress = false;
                if (button) button.disabled = false;
                if (input) input.disabled = false;
            }
        }

        async function quickShareFeedWin() {
            setFeedPostStatus('Publishing to the shared feed…');
            try {
                const txs = JSON.parse(localStorage.getItem(STORAGE_KEYS.transactions) || '[]');
                const latestWin = txs.find(t => (t.title || '').includes('Win'));
                const amount = Number(latestWin?.amount);
                if (!Number.isFinite(amount) || amount <= 0) {
                    throw new Error('There is no verified win available to share yet.');
                }
                const userLvl = getUserLevelData();
                const photo = getProfilePhoto();
                const newPost = {
                    id: 'post-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
                    userId: activeUser.id || null,
                    author: activeUser.name || 'Player_One',
                    authorLevel: userLvl.level,
                    authorTitle: userLvl.title,
                    authorPhoto: photo,
                    type: 'win',
                    amount: amount,
                    content: `🔥 Just racked up a ₦${amount.toLocaleString()} win in the OddZone Arena! Who thinks they can challenge me?`,
                    likes: 0,
                    likedByMe: false,
                    timestamp: Date.now(),
                    timeLabel: 'Just now'
                };
                await addPostToFeed(newPost);
                setFeedPostStatus('Win shared with other players.');
            } catch (error) {
                setFeedPostStatus(error?.message || 'The win could not be shared. Please try again.', true);
            }
        }

        async function postCustomChallengeToFeed() {
            try {
                const challenge = await ensureCustomChallengeOpened();
                if (!challenge) return;
                if (challenge.opponentId) {
                    throw new Error('This challenge has already been accepted and cannot be posted again.');
                }
                const existingPost = getSocialFeedPosts().find(post => post.challengeId === challenge.id);
                if (existingPost) {
                    try {
                        await broadcastFeedPost(existingPost);
                    } catch (error) {
                        closeCreateChallengeModal();
                        switchTab('home');
                        setFeedPostStatus(`Your challenge is still open and its stake remains locked, but its feed post failed: ${error?.message || 'Please try again.'}`, true);
                        return;
                    }
                    closeCreateChallengeModal();
                    switchTab('home');
                    setFeedPostStatus('Challenge shared with other players.');
                    return;
                }
                const game = GAME_CATALOG.find(candidate => candidate.id === challenge.gameId);
                const userLvl = getUserLevelData();
                const photo = getProfilePhoto();
                const newPost = {
                    id: 'duel-' + challenge.id,
                    challengeId: challenge.id,
                    userId: activeUser.id || null,
                    author: activeUser.name || 'Player_One',
                    authorLevel: userLvl.level,
                    authorTitle: userLvl.title,
                    authorPhoto: photo,
                    type: 'duel',
                    gameId: game.id,
                    gameTitle: game.title,
                    stake: challenge.stake,
                    content: `⚔️ Open 1v1 Challenge on ${game.title}! Match my ₦${challenge.stake.toLocaleString()} stake and let's see who gets the highest score in 2 minutes!`,
                    likes: 0,
                    likedByMe: false,
                    timestamp: Date.now(),
                    timeLabel: 'Just now'
                };
                try {
                    await addPostToFeed(newPost);
                } catch (error) {
                    closeCreateChallengeModal();
                    switchTab('home');
                    setFeedPostStatus(`Your challenge is created and its stake is locked, but the feed post failed: ${error?.message || 'Please try again.'}`, true);
                    return;
                }
                setCustomChallengeStatus('Challenge posted. Your stake is locked while it waits for an opponent.', false);
                closeCreateChallengeModal();
                switchTab('home');
                setFeedPostStatus('Challenge shared with other players.');
            } catch (error) {
                setCustomChallengeStatus(error?.message || 'Could not post the challenge.');
                console.warn('Could not post custom challenge:', error);
            }
        }

        async function likeFeedPost(postId) {
            if (!activeUser.id || activeUser.isGuest) {
                setFeedPostStatus('Sign in to like posts.', true);
                return;
            }
            if (feedLikeInProgress.has(postId)) return;
            const posts = getSocialFeedPosts();
            const post = posts.find(p => p.id === postId);
            if (!post) return;
            feedLikeInProgress.add(postId);
            try {
                if (typeof syncFeedLike !== 'function') {
                    throw new Error('The shared like service is unavailable. Refresh the app and try again.');
                }
                const result = await syncFeedLike(postId);
                post.likedByMe = result.liked;
                post.likes = result.likes;
                saveSocialFeedPosts(posts);
                renderHomeFeed();
                setFeedPostStatus('');
            } catch (error) {
                console.error('Could not update feed like:', error);
                setFeedPostStatus(error?.message || 'Could not update the like. Please try again.', true);
            } finally {
                feedLikeInProgress.delete(postId);
            }
        }

        async function toggleFollowUser(userId, userName = 'player') {
            if (!activeUser.id || activeUser.isGuest) {
                const modalStatus = document.getElementById('feed-profile-status');
                if (modalStatus) modalStatus.textContent = 'Sign in to follow players.';
                return;
            }
            if (!userId || userId === activeUser.id) return;
            const client = getSupabaseAuthClient();
            if (!client) {
                const modalStatus = document.getElementById('feed-profile-status');
                if (modalStatus) modalStatus.textContent = 'Follow service is unavailable. Check your connection.';
                return;
            }

            const wasFollowing = feedFollowedUserIds.has(userId);
            const followButton = document.querySelector('#feed-user-profile-modal [data-profile-follow]');
            if (followButton) followButton.disabled = true;
            const status = document.getElementById('feed-profile-status');
            if (status) status.textContent = wasFollowing ? 'Unfollowing…' : 'Following…';
            try {
                const result = wasFollowing
                    ? await client.from('user_follows')
                        .delete()
                        .eq('follower_id', activeUser.id)
                        .eq('followed_id', userId)
                    : await client.from('user_follows')
                        .insert({ follower_id: activeUser.id, followed_id: userId });
                if (result.error) throw result.error;
                if (wasFollowing) feedFollowedUserIds.delete(userId);
                else feedFollowedUserIds.add(userId);
                await loadProfileFollowCounts();
                if (status) status.textContent = wasFollowing ? `You unfollowed ${userName}.` : `You are following ${userName}.`;
                if (followButton) followButton.textContent = wasFollowing ? '+ Follow' : 'Following · Unfollow';
                renderHomeFeed();
                if (document.getElementById('feed-user-profile-modal')?.dataset.userId === userId) {
                    openFeedUserProfile(userId, userName,
                        document.querySelector(`[data-profile-user-id="${userId}"]`)?.dataset.profilePhoto || '',
                        document.querySelector(`[data-profile-user-id="${userId}"]`)?.dataset.profileLevel || '1',
                        document.querySelector(`[data-profile-user-id="${userId}"]`)?.dataset.profileTitle || 'Duelist');
                }
            } catch (error) {
                console.error('Could not update follow relationship:', error);
                if (status) status.textContent = error?.message || 'Could not update follow. Apply the social follows migration and try again.';
            } finally {
                if (followButton) followButton.disabled = false;
            }
        }

        async function acceptFeedDuel(encodedChallenge) {
            try {
                const payload = decodeChallengePayload(encodedChallenge);
                await showChallengeAcceptance(payload?.challengeId);
            } catch(e) {
                console.warn('Feed duel accept error:', e);
                const errEl = document.getElementById('accept-challenge-err');
                const modal = document.getElementById('custom-challenge-accept-modal');
                const unavailable = isChallengeUnavailableError(e);
                if (errEl) errEl.textContent = unavailable
                    ? 'That challenge was already accepted or closed. Check Open 1v1 Challenges for current matches.'
                    : e?.message || 'Could not verify this challenge.';
                if (modal) modal.classList.remove('hidden');
                if (unavailable && typeof window.loadPendingBets === 'function') window.loadPendingBets();
            }
        }

        // ── TOP 20 ARENA LEADERBOARD (SPECIFIC GAME) ─────────────────────────
        function renderGameLeaderboard(gameId) {
            const list = document.getElementById('game-leaderboard-list');
            if (!list) return;
            const render = entries => {
                if (!entries.length) {
                    list.innerHTML = '<p class="text-[10px] text-slate-500">No practice scores for this game yet.</p>';
                    return;
                }
                list.innerHTML = entries.map((entry, index) => {
                    const rank = index + 1;
                    const score = Number(entry.score) || 0;
                    const name = entry.player_name || entry.playerName || 'Player';
                    const safeName = String(name).replace(/[&<>"']/g, character => ({
                        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
                    })[character]);
                    const badgeColor = rank === 1
                    ? 'bg-amber-400 text-[#1a0e00] font-black'
                    : rank === 2
                    ? 'bg-slate-300 text-[#0f172a] font-black'
                    : rank === 3
                    ? 'bg-amber-600 text-white font-black'
                    : 'bg-white/5 text-slate-400 font-bold';
                    return `
                        <div class="flex items-center justify-between p-2 rounded-xl bg-black/40 border border-white/5 hover:border-cyan-400/30 transition text-xs">
                            <div class="flex items-center gap-2.5 min-w-0">
                                <span class="w-5 h-5 rounded-full ${badgeColor} flex items-center justify-center text-[10px] shrink-0">${rank}</span>
                                <span class="font-bold text-white truncate block text-[11px]">${safeName}</span>
                            </div>
                            <div class="text-right">
                                <span class="font-mono font-extrabold text-cyan-300 text-xs">${score.toLocaleString()}</span>
                                <span class="text-[9px] text-slate-500 block">pts</span>
                            </div>
                        </div>
                    `;
                }).join('');
            };

            const client = getSupabaseAuthClient();
            const cacheKey = `game:${gameId}`;
            if (client) {
                if (practiceLeaderboardCache.has(cacheKey)) {
                    render(practiceLeaderboardCache.get(cacheKey));
                    return;
                }
                if (practiceLeaderboardRequests.has(cacheKey)) return;
                list.innerHTML = '<p class="text-[10px] text-slate-500">Loading practice scores…</p>';
                practiceLeaderboardRequests.add(cacheKey);
                client.rpc('get_practice_leaderboard', { p_game_id: gameId })
                    .then(({ data, error }) => {
                        if (error) throw error;
                        const entries = Array.isArray(data) ? data : [];
                        practiceLeaderboardCache.set(cacheKey, entries);
                        render(entries);
                    })
                    .catch(error => {
                        console.warn('Could not load game practice leaderboard:', error);
                        list.innerHTML = '<p class="text-[10px] text-rose-300">Practice scores could not be loaded.</p>';
                    })
                    .finally(() => practiceLeaderboardRequests.delete(cacheKey));
                return;
            }

            const localScores = readPracticeScores()
                .filter(result => result.gameId === gameId)
                .sort((first, second) => second.score - first.score)
                .slice(0, 20);
            render(localScores);
        }

        // Auto-apply saved theme and preferences on load
        //
        // Deferred until DOMContentLoaded on purpose. renderHomeFeed() calls
        // feedTimeLabel(), which is defined in liveActivity.js -- a classic
        // script loaded with `defer`. Deferred scripts always run AFTER the
        // document has finished parsing, but this inline script executes during
        // parsing, so calling this straight away threw
        // "ReferenceError: feedTimeLabel is not defined". Because that throw
        // happened at the very end of this script, every function declaration
        // and binding above it still initialised, but every statement AFTER the
        // throw was skipped -- and more importantly the error escaped as an
        // uncaught exception that aborted the rest of the block, leaving the
        // home feed permanently blank and, on some paths, later top-level code
        // unrun. Deferred scripts are guaranteed by the spec to have executed
        // before DOMContentLoaded fires, so this is the earliest safe moment.
        document.addEventListener('DOMContentLoaded', function () {
            const savedTheme = localStorage.getItem('oddzone-theme') === 'light' ? 'light' : 'dark';
            applyTheme(savedTheme);
            updateThemeButtons(savedTheme);
            updateSoundUI();
            updateNotificationUI();
            checkUrlForCustomChallenge();
            renderProfileRecentActivity();
            updateUserAvatarsUI();
            updateProfileLevelUI();
            renderWithdrawalTicker();
            renderHomeFeed();
        });

        // ── launch-path handles for automated checks ─────────────────────────
        // These are plain function declarations, so inside this script the names
        // already resolve on the global scope; assigning them onto window is
        // only so an external harness (or the browser console) can reach them.
        window.verifyGameFileThenLaunch = verifyGameFileThenLaunch;
        window.checkGameFileAvailable = checkGameFileAvailable;
        window.showGameLoadError = showGameLoadError;
        window.launchGameModule = launchGameModule;

        // KYC entry points. The verification buttons live in the page BODY
        // (profile card, settings panel, KYC modal header and its submit
        // button) and use inline onclick handlers. Inline handlers resolve
        // their names on the GLOBAL object, but every one of these functions is
        // declared inside this script block, so the names were not on window: every
        // "Verify BVN" / submit tap threw
        //   ReferenceError: openKycModal is not defined
        // and the verification flow could not be started from the UI at all.
        // Exposing them here is what makes the front end reach the Edge
        // Function in the first place.
        window.openKycModal = openKycModal;
        window.closeKycModal = closeKycModal;
        window.startBiometricKyc = startBiometricKyc;
        window.checkBiometricKycStatus = checkBiometricKycStatus;
        window.openWithdrawModal = openWithdrawModal;

        // matchmaking.js (an ES module) reads these off window: they are
        // script-scoped here, so without the handles the duel screens lose the
        // game titles and the "top up wallet" shortcut. The routing helpers are
        // exposed as well so the catalog paths can be checked from the console.
        window.GAME_CATALOG = GAME_CATALOG;
        window.switchTab = switchTab;
        window.openGameOptions = openGameOptions;
        window.renderGameCards = renderGameCards;
        window.buildGameUrl = buildGameUrl;
        window.resolveGameUrl = resolveGameUrl;
        // assetUrl is declared at the top of this block now (see the note
        // there), so this handle is always resolvable.
        window.assetUrl = assetUrl;

        // Welcome-screen entry points. The "START PLAYING" / "Log in" buttons
        // use inline onclick handlers, and an inline handler resolves its names
        // on the GLOBAL object. These functions are declared in this script's
        // scope, so without these handles every tap threw
        //   ReferenceError: openWelcomeAuth is not defined
        // and the sign-up / log-in screen could not be opened at all.
        window.openWelcomeAuth = openWelcomeAuth;
        window.switchAuthTab = switchAuthTab;

        // Turn-banner handles. They are script-scoped, and the banner can be
        // raised from several async paths; expose the snoozes for diagnostics.
        try {
            window.showPoolTurnToast = showPoolTurnToast;
            window.hidePoolTurnToast = hidePoolTurnToast;
            window.poolTurnKeyFor = poolTurnKeyFor;
            window.dismissedPoolTurnKeys = duelReminderSnoozes;
            window.duelReminderSnoozes = duelReminderSnoozes;
        } catch (error) {
            console.warn('Could not expose the turn-banner handles:', error);
        }

        // Re-wire the welcome buttons after this file finishes, so a late re-render
        // of the welcome view can never leave them without a listener.
        window.__wireWelcomeAuthButtons = wireWelcomeAuthButtons;
        wireWelcomeAuthButtons();
        document.addEventListener('DOMContentLoaded', wireWelcomeAuthButtons);