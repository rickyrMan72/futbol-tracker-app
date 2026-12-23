import { db, collection, addDoc, getDocs, doc, updateDoc, auth, getDoc } from '../firebase-config.js';
import { mostrarNotificacion, confirmarAccion, extraerTiempoEfemeride, formatearTiempoAnotado } from '../ui.js';
import { todosLosJugadores, equipoIdActivo } from '../mod-jugadores.js';
import { DEFAULT_ACCIONES, DEFAULT_ACCIONES_RIVAL, asegurarCornersEnLista, esTarjetaAmarillaPropia } from '../mod-directo.js';

export async function recalcularResultadoPartido(partidoId, partidosEnMemoria = []) {
    try {
        const snap = await getDocs(collection(db, 'partidos', partidoId, 'efemerides'));
        let golesMios = 0;
        let golesRival = 0;
        snap.forEach(d => {
            const data = d.data();
            const tipo = data.tipo || data.accionId;
            if (tipo && typeof tipo === 'string' && tipo.startsWith('gol-')) {
                if (tipo === 'gol-rival') {
                    golesRival++;
                } else {
                    golesMios++;
                }
            }
        });

        const parEnMemoria = (partidosEnMemoria || []).find(p => p.id === partidoId);
        let esLocal = true;
        if (parEnMemoria) {
            esLocal = parEnMemoria.esLocal !== false;
        } else {
            const pDoc = await getDoc(doc(db, 'partidos', partidoId));
            if (pDoc.exists()) esLocal = pDoc.data().esLocal !== false;
        }

        const resultadoStr = esLocal ? `${golesMios} - ${golesRival}` : `${golesRival} - ${golesMios}`;
        await updateDoc(doc(db, 'partidos', partidoId), { resultado: resultadoStr });
        if (parEnMemoria) parEnMemoria.resultado = resultadoStr;
    } catch (err) {
        console.error("Error al recalcular resultado:", err);
    }
}

export function abrirModalAccionPartido(par, efemeride = null, onSaved = null, partidosEnMemoria = []) {
    const modal = document.getElementById('modal-accion-partido');
    if (!modal || !par) return;

    const tituloEl = document.getElementById('titulo-modal-accion-partido');
    const btnEquipoMio = document.getElementById('btn-accion-equipo-mio');
    const btnEquipoRival = document.getElementById('btn-accion-equipo-rival');
    const selectTipo = document.getElementById('select-accion-tipo');
    const containerJugPrincipal = document.getElementById('container-accion-jugador-principal');
    const selectJugador = document.getElementById('select-accion-jugador');
    const containerJugRival = document.getElementById('container-accion-jugador-rival');
    const inputJugRival = document.getElementById('input-accion-jugador-rival');
    const containerSustitucion = document.getElementById('container-accion-sustitucion');
    const selectJugSale = document.getElementById('select-accion-jugador-sale');
    const selectJugEntra = document.getElementById('select-accion-jugador-entra');
    const containerAsistencia = document.getElementById('container-accion-asistencia');
    const selectAsistente = document.getElementById('select-accion-asistente');
    const inputMinuto = document.getElementById('input-accion-minuto');
    const inputSegundo = document.getElementById('input-accion-segundo');
    const selectPeriodo = document.getElementById('select-accion-periodo');
    const inputNota = document.getElementById('input-accion-nota');

    const configAcc = par.configAcciones || DEFAULT_ACCIONES;
    const configRival = asegurarCornersEnLista(par.configAccionesRival || DEFAULT_ACCIONES_RIVAL);

    const eqId = par.equipoId || equipoIdActivo;
    const jugadoresEquipo = todosLosJugadores.filter(j => j.equipoId === eqId);
    jugadoresEquipo.sort((a, b) => (parseInt(a.dorsal) || 0) - (parseInt(b.dorsal) || 0));
    const convocados = par.convocados || [];

    const populateJugadoresSelect = (selectEl, defaultId = '', includeEmpty = false, emptyText = '-- Seleccionar jugador --') => {
        let opts = includeEmpty ? `<option value="">${emptyText}</option>` : '';
        jugadoresEquipo.forEach(j => {
            const esConv = convocados.includes(j.id);
            const tag = esConv ? ' (Convocado)' : '';
            opts += `<option value="${j.id}" ${j.id === defaultId ? 'selected' : ''}>#${j.dorsal || '?'} ${j.nombre}${tag}</option>`;
        });
        selectEl.innerHTML = opts;
    };

    let ambitoEquipo = 'mio';

    if (efemeride) {
        const eTipo = (efemeride.tipo || efemeride.accionId || '').toLowerCase();
        if (eTipo === 'corner-favor' || efemeride.esPropio || efemeride.ambito === 'propio') {
            ambitoEquipo = 'mio';
        } else if (eTipo.includes('rival') || eTipo === 'corner-contra' || efemeride.rival || (!efemeride.jugadorId && !efemeride.jugadorNombre)) {
            ambitoEquipo = 'rival';
        } else {
            ambitoEquipo = 'mio';
        }
    }

    const updateAccionesSelect = () => {
        if (ambitoEquipo === 'mio') {
            btnEquipoMio.className = "py-2 text-xs font-bold rounded-md transition-all bg-white text-slate-800 shadow-sm border border-slate-200";
            btnEquipoRival.className = "py-2 text-xs font-bold rounded-md transition-all text-slate-600 hover:text-slate-800";
            containerJugPrincipal.classList.remove('hidden');
            containerJugRival.classList.add('hidden');

            let propiasOpts = configAcc.filter(a => a.isActive !== false);
            if (!propiasOpts.some(a => a.id === 'corner-favor')) {
                propiasOpts = [...propiasOpts, { id: 'corner-favor', nombre: 'Córner a favor' }];
            }

            selectTipo.innerHTML = propiasOpts.map(a => `
                <option value="${a.id}">${a.nombre}</option>
            `).join('');
        } else {
            btnEquipoRival.className = "py-2 text-xs font-bold rounded-md transition-all bg-white text-rose-700 shadow-sm border border-slate-200";
            btnEquipoMio.className = "py-2 text-xs font-bold rounded-md transition-all text-slate-600 hover:text-slate-800";
            containerJugPrincipal.classList.add('hidden');
            containerJugRival.classList.remove('hidden');

            let combinedRival = configRival.filter(r => !r.esPropio && r.id !== 'corner-favor');
            const rivalIds = combinedRival.map(r => r.id);
            [
                { id: 'gol-rival', nombre: 'Gol Rival' },
                { id: 'tiro-rival', nombre: 'Tiro Rival' },
                { id: 'corner-contra', nombre: 'Córner en contra' },
                { id: 'falta-rival', nombre: 'Falta Rival' },
                { id: 'amarilla-rival', nombre: 'Amarilla rival' },
                { id: 'roja-rival', nombre: 'Roja rival' }
            ].forEach(defR => {
                if (!rivalIds.includes(defR.id)) combinedRival.push(defR);
            });

            selectTipo.innerHTML = combinedRival.map(a => `
                <option value="${a.id}">${a.nombre}</option>
            `).join('');
        }
        updateFormVisibility();
    };

    const updateFormVisibility = () => {
        const t = selectTipo.value;
        const isSust = (t === 'sustitucion' || t === 'sustitucion-lesion');
        const isGolMio = ambitoEquipo === 'mio' && typeof t === 'string' && t.startsWith('gol-') && t !== 'gol-rival';
        const isCornerEquipo = ambitoEquipo === 'mio' && (t === 'corner-favor' || t === 'corner');

        if (ambitoEquipo === 'mio') {
            if (isSust) {
                containerSustitucion.classList.remove('hidden');
                containerJugPrincipal.classList.add('hidden');
            } else {
                containerSustitucion.classList.add('hidden');
                containerJugPrincipal.classList.remove('hidden');
                const currentSelJug = selectJugador.value;
                populateJugadoresSelect(
                    selectJugador,
                    currentSelJug,
                    isCornerEquipo,
                    '-- Equipo (Sin jugador específico) --'
                );
            }

            if (isGolMio) {
                containerAsistencia.classList.remove('hidden');
            } else {
                containerAsistencia.classList.add('hidden');
            }
        } else {
            containerSustitucion.classList.add('hidden');
            containerAsistencia.classList.add('hidden');
        }
    };

    btnEquipoMio.onclick = () => {
        ambitoEquipo = 'mio';
        updateAccionesSelect();
    };
    btnEquipoRival.onclick = () => {
        ambitoEquipo = 'rival';
        updateAccionesSelect();
    };
    selectTipo.onchange = updateFormVisibility;

    populateJugadoresSelect(selectJugador, efemeride?.jugadorId || '');
    populateJugadoresSelect(selectJugSale, efemeride?.jugadorId || '', true, '-- Jugador que sale --');
    populateJugadoresSelect(selectJugEntra, efemeride?.jugadorEntraId || '', true, '-- Jugador que entra --');
    populateJugadoresSelect(selectAsistente, efemeride?.asistenteId || '', true, '-- Sin asistencia / Jugada individual --');

    updateAccionesSelect();

    if (efemeride) {
        tituloEl.innerHTML = `<i class="fa-solid fa-pen-to-square mr-2 text-blue-600"></i> Editar Acción`;
        modal.dataset.editId = efemeride.id;

        const eTipo = efemeride.tipo || efemeride.accionId;
        if (eTipo) {
            selectTipo.value = eTipo;
        }
        updateFormVisibility();

        if (efemeride.jugadorId) {
            selectJugador.value = efemeride.jugadorId;
            selectJugSale.value = efemeride.jugadorId;
        }
        if (efemeride.jugadorEntraId) {
            selectJugEntra.value = efemeride.jugadorEntraId;
        }
        if (efemeride.asistenteId) {
            selectAsistente.value = efemeride.asistenteId;
        }
        if (efemeride.jugadorRival || efemeride.jugadorNombre) {
            inputJugRival.value = efemeride.jugadorRival || (ambitoEquipo === 'rival' ? efemeride.jugadorNombre : '');
        } else {
            inputJugRival.value = '';
        }

        const tInfo = extraerTiempoEfemeride(efemeride);
        inputMinuto.value = tInfo.min;
        if (inputSegundo) inputSegundo.value = String(tInfo.sec).padStart(2, '0');
        selectPeriodo.value = efemeride.periodo || (tInfo.min > 45 ? '2ª Parte' : '1ª Parte');
        inputNota.value = efemeride.nota || '';
    } else {
        tituloEl.innerHTML = `<i class="fa-solid fa-bolt mr-2 text-blue-600"></i> Añadir Acción`;
        delete modal.dataset.editId;
        inputJugRival.value = '';
        inputNota.value = '';

        let minSugerido = 0;
        let secSugerido = 0;
        let perSugerido = '1ª Parte';
        if (par.cronometro) {
            if (par.cronometro.periodo) perSugerido = par.cronometro.periodo;
            let msActuales = par.cronometro.tiempoAcumulado || 0;
            if (par.cronometro.estado === 'corriendo' && par.cronometro.ultimoInicioTimer) {
                msActuales += (Date.now() - par.cronometro.ultimoInicioTimer);
            }
            if (msActuales > 0) {
                const totalSecs = Math.floor(msActuales / 1000);
                minSugerido = Math.floor(totalSecs / 60);
                secSugerido = totalSecs % 60;
            }
        }
        inputMinuto.value = minSugerido;
        if (inputSegundo) inputSegundo.value = String(secSugerido).padStart(2, '0');
        selectPeriodo.value = perSugerido;
        updateFormVisibility();
    }

    inputMinuto.oninput = () => {
        const val = parseInt(inputMinuto.value, 10);
        if (val > 45 && selectPeriodo.value === '1ª Parte') {
            selectPeriodo.value = '2ª Parte';
        } else if (val <= 45 && selectPeriodo.value === '2ª Parte' && !efemeride) {
            selectPeriodo.value = '1ª Parte';
        }
    };

    if (inputSegundo) {
        inputSegundo.onchange = () => {
            let val = parseInt(inputSegundo.value, 10) || 0;
            if (val < 0) val = 0;
            if (val > 59) val = 59;
            inputSegundo.value = String(val).padStart(2, '0');
        };
    }

    const closeModalAccion = () => {
        modal.classList.add('hidden');
        delete modal.dataset.editId;
    };

    document.getElementById('btn-close-modal-accion-partido').onclick = closeModalAccion;
    document.getElementById('btn-cancel-modal-accion-partido').onclick = closeModalAccion;

    document.getElementById('btn-save-modal-accion-partido').onclick = async () => {
        const tipoId = selectTipo.value;
        if (!tipoId) return alert("Selecciona un tipo de acción.");

        const isSust = (tipoId === 'sustitucion' || tipoId === 'sustitucion-lesion');
        const minVal = Math.max(0, parseInt(inputMinuto.value, 10) || 0);
        let segVal = inputSegundo ? parseInt(inputSegundo.value, 10) || 0 : 0;
        if (isNaN(segVal) || segVal < 0) segVal = 0;
        if (segVal > 59) segVal = 59;
        if (inputSegundo) inputSegundo.value = String(segVal).padStart(2, '0');

        const tiempoStr = formatearTiempoAnotado(minVal, segVal);
        const totalMs = (minVal * 60 + segVal) * 1000;
        const periodoVal = selectPeriodo.value || '1ª Parte';
        const notaVal = inputNota.value.trim();

        const allAccs = [...configAcc, ...configRival, ...DEFAULT_ACCIONES, ...DEFAULT_ACCIONES_RIVAL];
        const accDef = allAccs.find(a => a.id === tipoId) || {
            id: tipoId,
            nombre: tipoId,
            icon: tipoId.includes('gol') ? 'fa-futbol' : (tipoId.includes('tarjeta') || tipoId.includes('amarilla') || tipoId.includes('roja') ? 'fa-square' : 'fa-bolt'),
            color: tipoId.includes('gol') ? 'text-emerald-500' : (tipoId.includes('roja') ? 'text-red-500' : (tipoId.includes('amarilla') ? 'text-amber-500' : 'text-slate-500'))
        };

        const eData = {
            tipo: tipoId,
            nombre: accDef.nombre,
            icon: accDef.icon || 'fa-bolt',
            color: accDef.color || 'text-slate-500',
            periodo: periodoVal,
            minuto: minVal,
            segundo: segVal,
            minutoMs: totalMs,
            tiempoAnotado: tiempoStr,
            creadoPor: auth.currentUser ? auth.currentUser.uid : 'anon',
            timestamp: efemeride?.timestamp || Date.now()
        };

        if (notaVal) eData.nota = notaVal;

        if (ambitoEquipo === 'mio') {
            if (isSust) {
                const jSaleId = selectJugSale.value;
                const jEntraId = selectJugEntra.value;
                if (!jSaleId || !jEntraId) return alert("Selecciona el jugador que sale y el jugador que entra.");
                if (jSaleId === jEntraId) return alert("El jugador que sale no puede ser el mismo que entra.");

                const jSale = todosLosJugadores.find(j => j.id === jSaleId);
                const jEntra = todosLosJugadores.find(j => j.id === jEntraId);

                eData.jugadorId = jSaleId;
                eData.jugadorNombre = jSale?.nombre || '';
                eData.jugadorDorsal = jSale?.dorsal || '';
                eData.jugadorEntraId = jEntraId;
                eData.jugadorEntraNombre = jEntra?.nombre || '';
                eData.jugadorEntraDorsal = jEntra?.dorsal || '';
            } else {
                const jId = selectJugador.value;
                const permiteSinJugador = (tipoId === 'corner-favor' || tipoId === 'corner');
                if (!jId && !permiteSinJugador) return alert("Selecciona un jugador.");
                if (jId) {
                    const jInfo = todosLosJugadores.find(j => j.id === jId);
                    eData.jugadorId = jId;
                    eData.jugadorNombre = jInfo?.nombre || '';
                    eData.jugadorDorsal = jInfo?.dorsal || '';
                } else {
                    eData.ambito = 'propio';
                    eData.esPropio = true;
                    eData.rival = false;
                }

                if (accDef.isPositive !== undefined) eData.isPositive = accDef.isPositive;
                if (accDef.score !== undefined && jId) eData.score = accDef.score;

                const asisId = selectAsistente.value;
                if (asisId && typeof tipoId === 'string' && tipoId.startsWith('gol-')) {
                    const asisJug = todosLosJugadores.find(j => j.id === asisId);
                    eData.asistenteId = asisId;
                    eData.asistenteNombre = asisJug?.nombre || '';
                }
            }
        } else {
            eData.ambito = 'rival';
            eData.esPropio = false;
            eData.rival = true;
            const nomRivalJug = inputJugRival.value.trim();
            if (nomRivalJug) {
                eData.jugadorNombre = nomRivalJug;
                eData.jugadorRival = nomRivalJug;
            } else {
                eData.jugadorNombre = par.rival || 'Rival';
            }
        }

        try {
            const editId = modal.dataset.editId;

            if (ambitoEquipo === 'mio' && !isSust && eData.jugadorId && esTarjetaAmarillaPropia(eData)) {
                const snapPrev = await getDocs(collection(db, 'partidos', par.id, 'efemerides'));
                const otrasAmarillas = snapPrev.docs.filter(d => {
                    if (editId && d.id === editId) return false;
                    const data = d.data();
                    return data.jugadorId === eData.jugadorId && esTarjetaAmarillaPropia(data);
                }).length;

                if (otrasAmarillas >= 1) {
                    const ok = await confirmarAccion(
                        `${eData.jugadorNombre || 'Este jugador'} ya tiene una tarjeta amarilla en este partido. La 2ª amarilla supone TARJETA ROJA, expulsión y 1 partido de sanción. ¿Registrar como doble amarilla?`,
                        'Registrar 2ª Amarilla',
                        'text-rose-600'
                    );
                    if (!ok) return;
                    eData.dobleAmarilla = true;
                    eData.nombre = '2ª Amarilla (Tarjeta Roja)';
                    eData.color = 'text-rose-600';
                    eData.icon = 'fa-square';
                    if (!notaVal) eData.nota = 'Expulsión por doble tarjeta amarilla';
                } else {
                    eData.dobleAmarilla = false;
                }
            }

            if (editId) {
                await updateDoc(doc(db, 'partidos', par.id, 'efemerides', editId), eData);
                mostrarNotificacion(eData.dobleAmarilla ? "2ª Amarilla (Roja) actualizada" : "Acción actualizada");
            } else {
                await addDoc(collection(db, 'partidos', par.id, 'efemerides'), eData);

                if (eData.asistenteId && typeof tipoId === 'string' && tipoId.startsWith('gol-')) {
                    const asisJug = todosLosJugadores.find(j => j.id === eData.asistenteId);
                    const asisDef = allAccs.find(a => a.id === 'asistencia') || { nombre: 'Asistencia', icon: 'fa-handshake', color: 'text-blue-500', isPositive: true, score: 2 };
                    await addDoc(collection(db, 'partidos', par.id, 'efemerides'), {
                        tipo: 'asistencia',
                        nombre: asisDef.nombre,
                        icon: asisDef.icon,
                        color: asisDef.color,
                        periodo: periodoVal,
                        minuto: minVal,
                        segundo: segVal,
                        minutoMs: totalMs,
                        tiempoAnotado: tiempoStr,
                        jugadorId: asisJug?.id,
                        jugadorNombre: asisJug?.nombre || '',
                        jugadorDorsal: asisJug?.dorsal || '',
                        timestamp: Date.now() + 10,
                        creadoPor: auth.currentUser ? auth.currentUser.uid : 'anon',
                        nota: `Para el gol de ${eData.jugadorNombre}`
                    });
                }

                mostrarNotificacion("Acción añadida");
            }

            await recalcularResultadoPartido(par.id, partidosEnMemoria);

            closeModalAccion();

            if (typeof onSaved === 'function') {
                onSaved();
            }
        } catch (err) {
            console.error("Error al guardar acción:", err);
            mostrarNotificacion("Error al guardar acción", true);
        }
    };

    modal.classList.remove('hidden');
}
