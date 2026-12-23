export function mostrarNotificacion(mensaje, esError = false) {
    const alerta = document.createElement('div');
    alerta.className = `fixed bottom-4 right-4 text-white px-6 py-3 rounded-lg shadow-xl fade-in z-[70] ${esError ? 'bg-red-500' : 'bg-slate-800'}`;
    alerta.innerHTML = `<i class="fa-solid ${esError ? 'fa-triangle-exclamation' : 'fa-check-circle'} mr-2"></i> ${mensaje}`;
    document.body.appendChild(alerta);
    setTimeout(() => alerta.remove(), 3000);
}

export function confirmarAccion(
    mensaje,
    textoConfirmar = "Eliminar",
    colorConfirmar = "text-red-600",
    textoCancelar = "Cancelar",
    opciones = {}
) {
    // Prevent multiple modals if the user clicks quickly
    document.querySelectorAll('.confirm-overlay-dialog').forEach(el => el.remove());

    const titulo = opciones.titulo || 'Confirmación';
    const icono = opciones.icono || 'fa-triangle-exclamation';
    const colorIcono = opciones.colorIcono || 'bg-red-100 text-red-500';

    return new Promise(resolve => {
        const overlay = document.createElement('div');
        overlay.className = 'confirm-overlay-dialog fixed inset-0 bg-slate-900 bg-opacity-50 z-[70] flex items-center justify-center p-4 fade-in';
        overlay.innerHTML = `
            <div class="bg-white rounded-xl shadow-xl w-full max-w-sm overflow-hidden">
                <div class="p-5 flex flex-col items-center text-center">
                    <div class="w-12 h-12 ${colorIcono} rounded-full flex items-center justify-center text-2xl mb-4">
                        <i class="fa-solid ${icono}"></i>
                    </div>
                    <h3 class="text-lg font-bold text-slate-800 mb-2">${titulo}</h3>
                    <p class="text-slate-600 text-sm">${mensaje}</p>
                </div>
                <div class="flex border-t border-slate-100 bg-slate-50">
                    <button id="btn-cancel-confirm" class="flex-1 py-3 text-slate-600 font-medium hover:bg-slate-100 transition-colors">${textoCancelar}</button>
                    <button id="btn-accept-confirm" class="flex-1 py-3 ${colorConfirmar} font-bold hover:bg-slate-100 border-l border-slate-100 transition-colors">${textoConfirmar}</button>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);

        const close = (result) => {
            overlay.remove();
            resolve(result);
        };

        // We use {once: true} to avoid any double triggers
        overlay.querySelector('#btn-cancel-confirm').addEventListener('click', () => close(false), {once: true});
        overlay.querySelector('#btn-accept-confirm').addEventListener('click', () => close(true), {once: true});
    });
}

export function bindModal(idModal, idBtnOpen, idBtnClose, idBtnCancel, funcExtraOpen = null, funcExtraClose = null) {
    const modal = document.getElementById(idModal);
    const openModal = () => { if (funcExtraOpen) funcExtraOpen(); modal.classList.remove('hidden'); };
    const closeModal = () => {
        modal.classList.add('hidden');
        if (funcExtraClose) funcExtraClose();
    };
    
    const btnOpen = document.getElementById(idBtnOpen);
    if (btnOpen) btnOpen.addEventListener('click', openModal);
    
    const btnClose = document.getElementById(idBtnClose);
    if (btnClose) btnClose.addEventListener('click', closeModal);
    
    if (idBtnCancel) {
        const btnCancel = document.getElementById(idBtnCancel);
        if (btnCancel) btnCancel.addEventListener('click', closeModal);
    }
    return closeModal;
}

export function initNavigation() {
    const navLinks = document.querySelectorAll('.nav-link');
    const views = document.querySelectorAll('.app-view');
    const headerTitle = document.getElementById('header-title');
    const titulos = { 'view-dashboard': 'Panel de Control', 'view-plantilla': 'Plantilla', 'view-ejercicios': 'Ejercicios', 'view-sesiones': 'Sesiones', 'view-partidos': 'Partidos', 'view-pizarra': 'Pizarra', 'view-estadisticas': 'Estadísticas Globales', 'view-configuracion': 'Configuración' };

    const btnMobileMenu = document.getElementById('btn-mobile-menu');
    const sidebar = document.getElementById('sidebar');

    if (btnMobileMenu && sidebar) {
        // Asegurar clases base para control manual
        sidebar.classList.add('absolute', 'md:relative', 'inset-y-0', 'left-0', 'h-full', 'z-50');
        
        btnMobileMenu.addEventListener('click', () => {
            if (window.innerWidth >= 768) {
                // Modo Desktop
                if (sidebar.classList.contains('md:flex')) {
                    sidebar.classList.remove('md:flex');
                    sidebar.classList.add('hidden'); // Ocultar
                } else {
                    sidebar.classList.add('md:flex');
                    sidebar.classList.remove('hidden'); // Mostrar
                }
            } else {
                // Modo Mobile
                sidebar.classList.toggle('hidden');
                sidebar.classList.toggle('flex');
            }
        });
    }

    navLinks.forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            navLinks.forEach(l => {
                l.classList.remove('bg-emerald-600', 'border-emerald-400');
                l.classList.add('hover:bg-slate-800', 'hover:text-white', 'border-transparent');
            });
            link.classList.remove('hover:bg-slate-800', 'hover:text-white', 'border-transparent');
            link.classList.add('bg-emerald-600', 'text-white', 'border-emerald-400');
            const targetId = link.getAttribute('data-target');
            views.forEach(v => v.classList.add('hidden'));
            document.getElementById(targetId).classList.remove('hidden');
            headerTitle.textContent = titulos[targetId];

            if (sidebar) {
                if (window.innerWidth < 768) {
                    // Hide sidebar after click on mobile
                    sidebar.classList.add('hidden');
                    sidebar.classList.remove('flex');
                } else if (targetId === 'view-directo' || targetId === 'view-pizarra') {
                    // Auto-hide on desktop for fullscreen views
                    sidebar.classList.remove('md:flex');
                    sidebar.classList.add('hidden');
                } else {
                    // Make sure it is visible for standard views
                    sidebar.classList.add('md:flex');
                    sidebar.classList.remove('hidden');
                }
            }

            document.dispatchEvent(new CustomEvent('view-changed', { detail: targetId }));
        });
    });
}

export function initChart() {
    // Chart initialization will be dynamic based on last match
}

export function getPeriodoOrder(periodo, minuto = 0) {
    if (!periodo) {
        if (minuto > 90) return 4;
        if (minuto > 45) return 3;
        return 1;
    }
    const p = String(periodo).toLowerCase().trim();
    if (p.includes('1') && (p.includes('parte') || p.includes('tiempo'))) return 1;
    if (p.includes('descanso')) return 2;
    if (p.includes('2') && (p.includes('parte') || p.includes('tiempo'))) return 3;
    if (p.includes('prórroga 1') || p.includes('prorroga 1') || (p.includes('prórroga') && p.includes('1')) || (p.includes('prorroga') && p.includes('1'))) return 4;
    if (p.includes('prórroga 2') || p.includes('prorroga 2') || (p.includes('prórroga') && p.includes('2')) || (p.includes('prorroga') && p.includes('2'))) return 5;
    if (p.includes('penalti')) return 6;
    if (p.includes('finalizado')) return 7;
    return 1;
}

export function formatearTiempoAnotado(min, sec) {
    const m = String(Math.max(0, parseInt(min, 10) || 0)).padStart(2, '0');
    const s = String(Math.max(0, Math.min(59, parseInt(sec, 10) || 0))).padStart(2, '0');
    return `${m}:${s}`;
}

export function extraerTiempoEfemeride(ef) {
    if (!ef) return { min: 0, sec: 0, totalSegundos: 0, periodoOrder: 1 };
    
    let min = 0;
    let sec = 0;
    
    if (ef.minuto !== undefined && ef.minuto !== null && !isNaN(ef.minuto)) {
        min = parseInt(ef.minuto, 10) || 0;
    } else if (ef.tiempoAnotado && typeof ef.tiempoAnotado === 'string' && ef.tiempoAnotado.includes(':')) {
        const parts = ef.tiempoAnotado.split(':');
        min = parseInt(parts[0], 10) || 0;
    } else if (ef.minutoMs !== undefined && ef.minutoMs !== null && !isNaN(ef.minutoMs)) {
        min = Math.floor(ef.minutoMs / 60000);
    }
    
    if (ef.segundo !== undefined && ef.segundo !== null && !isNaN(ef.segundo)) {
        sec = parseInt(ef.segundo, 10) || 0;
    } else if (ef.tiempoAnotado && typeof ef.tiempoAnotado === 'string' && ef.tiempoAnotado.includes(':')) {
        const parts = ef.tiempoAnotado.split(':');
        sec = parseInt(parts[1], 10) || 0;
    } else if (ef.minutoMs !== undefined && ef.minutoMs !== null && !isNaN(ef.minutoMs)) {
        sec = Math.floor((ef.minutoMs % 60000) / 1000);
    }
    
    const periodoOrder = getPeriodoOrder(ef.periodo, min);
    const totalSegundos = (min * 60) + sec;
    
    return { min, sec, totalSegundos, periodoOrder };
}

export function compararEfemeridesAsc(a, b) {
    const tA = extraerTiempoEfemeride(a);
    const tB = extraerTiempoEfemeride(b);
    
    // Comparar por orden de periodo
    if (tA.periodoOrder !== tB.periodoOrder) {
        return tA.periodoOrder - tB.periodoOrder;
    }
    
    // Si están en el mismo periodo, comparar por segundos totales dentro del partido
    if (tA.totalSegundos !== tB.totalSegundos) {
        return tA.totalSegundos - tB.totalSegundos;
    }
    
    // Desempate por timestamp
    return (a.timestamp || 0) - (b.timestamp || 0);
}

export function compararEfemeridesDesc(a, b) {
    return compararEfemeridesAsc(b, a);
}

export function renderTop3CardHTML(titulo, iconClass, colorClass, bgLightClass, items, suffix = '') {
    const medallas = [
        { badge: '1º', bg: 'bg-amber-100 text-amber-800 border-amber-300' },
        { badge: '2º', bg: 'bg-slate-100 text-slate-700 border-slate-300' },
        { badge: '3º', bg: 'bg-orange-100 text-orange-800 border-orange-300' },
        { badge: '4º', bg: 'bg-slate-50 text-slate-600 border-slate-200' },
        { badge: '5º', bg: 'bg-slate-50 text-slate-600 border-slate-200' }
    ];

    let itemsHtml = '';
    if (!items || items.length === 0) {
        itemsHtml = `
            <div class="py-4 text-center text-slate-400">
                <i class="fa-regular fa-folder-open text-base mb-1 opacity-50 block"></i>
                <span class="text-xs italic">Sin registros</span>
            </div>
        `;
    } else {
        itemsHtml = `
            <div class="space-y-1.5">
                ${items.map((item, idx) => {
                    const m = medallas[idx] || { badge: `${idx + 1}º`, bg: 'bg-slate-50 text-slate-600 border-slate-200' };
                    const tieneMedia = item.media !== undefined && item.media !== null;
                    return `
                        <div class="flex items-center justify-between p-1.5 sm:p-2 rounded-lg bg-slate-50 hover:bg-slate-100 transition-colors border border-slate-100">
                            <div class="flex items-center gap-1.5 sm:gap-2 min-w-0">
                                <span class="w-5 h-5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center font-black text-[10px] sm:text-[11px] border ${m.bg} shrink-0">
                                    ${m.badge}
                                </span>
                                <span class="font-bold text-xs text-slate-800 truncate" title="${item.nombre}">
                                    ${item.dorsal ? '#' + item.dorsal + ' ' : ''}${item.nombre}
                                </span>
                            </div>
                            <div class="flex items-center gap-1.5 ml-2 shrink-0">
                                <span class="font-black text-xs sm:text-sm px-2 py-0.5 rounded-md ${bgLightClass} ${colorClass}" title="Total acumulado">
                                    ${item.valor} ${suffix}
                                </span>
                                ${tieneMedia ? `
                                    <span class="text-[10px] sm:text-xs font-semibold px-1.5 py-0.5 rounded bg-white text-slate-500 border border-slate-200 whitespace-nowrap" title="Media por partido">
                                        <i class="fa-solid fa-chart-line text-[9px] mr-0.5 text-slate-400"></i>${item.media}/p
                                    </span>
                                ` : ''}
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
        `;
    }

    return `
        <div class="bg-white rounded-xl border border-slate-100 shadow-xs p-3 sm:p-4 flex flex-col justify-between">
            <div class="flex items-center justify-between mb-2.5 border-b border-slate-100 pb-2">
                <h5 class="text-xs font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1.5 truncate">
                    <i class="fa-solid ${iconClass} ${colorClass}"></i> <span class="truncate">${titulo}</span>
                </h5>
            </div>
            ${itemsHtml}
        </div>
    `;
}

function esDataUrlImagenSegura(val) {
    return typeof val === 'string' && /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(val);
}

function esUrlImagenValida(val) {
    if (typeof val !== 'string') return false;
    const trimmed = val.trim();
    if (!trimmed) return false;
    if (esDataUrlImagenSegura(trimmed)) return true;
    try {
        const parsed = new URL(trimmed);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
        return false;
    }
}

function comprimirEscudoArchivo(file, maxSize = 180) {
    return new Promise((resolve, reject) => {
        if (!file || !file.type || !file.type.startsWith('image/')) {
            reject(new Error('Selecciona un archivo de imagen válido (PNG, JPG, WebP o SVG).'));
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            reject(new Error('La imagen supera el tamaño máximo permitido (5 MB).'));
            return;
        }

        const reader = new FileReader();
        reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
        reader.onload = (event) => {
            const img = new Image();
            img.onerror = () => reject(new Error('El archivo no contiene una imagen válida.'));
            img.onload = () => {
                const renderToDataUrl = (limit, mime, quality, fillBg = null) => {
                    const canvas = document.createElement('canvas');
                    const ctx = canvas.getContext('2d');
                    if (!ctx) return '';

                    let width = img.naturalWidth || img.width || limit;
                    let height = img.naturalHeight || img.height || limit;

                    if (width > height) {
                        if (width > limit) {
                            height = Math.max(1, Math.round((height * limit) / width));
                            width = limit;
                        }
                    } else if (height > limit) {
                        width = Math.max(1, Math.round((width * limit) / height));
                        height = limit;
                    }

                    canvas.width = width;
                    canvas.height = height;
                    if (fillBg) {
                        ctx.fillStyle = fillBg;
                        ctx.fillRect(0, 0, width, height);
                    }
                    ctx.drawImage(img, 0, 0, width, height);
                    return canvas.toDataURL(mime, quality);
                };

                // Intentar WebP (conserva transparencia y pesa muy poco); si no, PNG
                let dataUrl = renderToDataUrl(maxSize, 'image/webp', 0.85);
                if (!dataUrl || !dataUrl.startsWith('data:image/webp')) {
                    dataUrl = renderToDataUrl(maxSize, 'image/png', 0.9);
                }

                // Si sigue siendo pesada para Firestore, reducir tamaño o pasar a JPEG ligero
                if (dataUrl.length > 90000) {
                    dataUrl = renderToDataUrl(140, 'image/webp', 0.72);
                    if (!dataUrl || !dataUrl.startsWith('data:image/webp') || dataUrl.length > 90000) {
                        dataUrl = renderToDataUrl(140, 'image/jpeg', 0.78, '#ffffff');
                    }
                }

                if (!dataUrl) {
                    reject(new Error('No se pudo procesar la imagen del escudo.'));
                    return;
                }

                resolve(dataUrl);
            };
            img.src = event.target.result;
        };
        reader.readAsDataURL(file);
    });
}

export function setupEscudoPicker({
    fileInputId,
    urlInputId,
    valueInputId,
    previewImgId,
    placeholderId,
    clearBtnId,
    statusId,
    maxSize = 180
}) {
    const fileInput = document.getElementById(fileInputId);
    const urlInput = document.getElementById(urlInputId);
    const valueInput = document.getElementById(valueInputId);
    const previewImg = document.getElementById(previewImgId);
    const placeholder = document.getElementById(placeholderId);
    const clearBtn = document.getElementById(clearBtnId);
    const statusEl = document.getElementById(statusId);
    const defaultStatus = statusEl ? statusEl.textContent : '';

    const setStatus = (text, isError = false) => {
        if (!statusEl) return;
        statusEl.textContent = text;
        statusEl.classList.toggle('text-red-500', isError);
        statusEl.classList.toggle('text-emerald-600', !isError && Boolean(text) && text !== defaultStatus);
        statusEl.classList.toggle('text-slate-400', !isError && (!text || text === defaultStatus));
    };

    const showPreview = (src) => {
        if (!previewImg || !placeholder) return;
        if (src && esUrlImagenValida(src)) {
            previewImg.src = src;
            previewImg.classList.remove('hidden');
            placeholder.classList.add('hidden');
        } else {
            previewImg.removeAttribute('src');
            previewImg.classList.add('hidden');
            placeholder.classList.remove('hidden');
        }
    };

    const updateClearBtn = (visible) => {
        if (!clearBtn) return;
        clearBtn.classList.toggle('hidden', !visible);
    };

    const reset = () => {
        if (valueInput) valueInput.value = '';
        if (urlInput) urlInput.value = '';
        if (fileInput) fileInput.value = '';
        showPreview('');
        updateClearBtn(false);
        setStatus(defaultStatus, false);
    };

    const setValue = (rawValue) => {
        const val = typeof rawValue === 'string' ? rawValue.trim() : '';
        if (fileInput) fileInput.value = '';
        if (!val) {
            reset();
            return;
        }
        if (valueInput) valueInput.value = val;
        if (esDataUrlImagenSegura(val)) {
            if (urlInput) urlInput.value = '';
            const approxKb = Math.max(1, Math.round((val.length * 0.75) / 1024));
            setStatus(`Archivo cargado (~${approxKb} KB)`, false);
        } else {
            if (urlInput) urlInput.value = val;
            setStatus('Escudo cargado desde URL', false);
        }
        showPreview(val);
        updateClearBtn(true);
    };

    const getValue = () => {
        if (valueInput && valueInput.value.trim()) return valueInput.value.trim();
        if (urlInput && urlInput.value.trim()) return urlInput.value.trim();
        return '';
    };

    if (previewImg) {
        previewImg.addEventListener('error', () => {
            if (previewImg.getAttribute('src')) {
                previewImg.classList.add('hidden');
                if (placeholder) placeholder.classList.remove('hidden');
                setStatus('No se pudo cargar la vista previa de la imagen', true);
            }
        });
        previewImg.addEventListener('load', () => {
            if (previewImg.getAttribute('src')) {
                previewImg.classList.remove('hidden');
                if (placeholder) placeholder.classList.add('hidden');
            }
        });
    }

    if (urlInput) {
        urlInput.addEventListener('input', () => {
            const urlVal = urlInput.value.trim();
            if (fileInput) fileInput.value = '';
            if (valueInput) valueInput.value = urlVal;
            if (!urlVal) {
                showPreview('');
                updateClearBtn(false);
                setStatus(defaultStatus, false);
            } else if (esUrlImagenValida(urlVal)) {
                showPreview(urlVal);
                updateClearBtn(true);
                setStatus('Escudo cargado desde URL', false);
            } else {
                showPreview('');
                updateClearBtn(true);
                setStatus('Introduce una URL que empiece por http:// o https://', true);
            }
        });
    }

    if (fileInput) {
        fileInput.addEventListener('change', async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setStatus('Optimizando imagen...', false);
            try {
                const dataUrl = await comprimirEscudoArchivo(file, maxSize);
                if (valueInput) valueInput.value = dataUrl;
                if (urlInput) urlInput.value = '';
                showPreview(dataUrl);
                updateClearBtn(true);
                const approxKb = Math.max(1, Math.round((dataUrl.length * 0.75) / 1024));
                setStatus(`Archivo listo: ${file.name} (~${approxKb} KB)`, false);
            } catch (err) {
                fileInput.value = '';
                const msg = err?.message || 'Error al procesar el escudo';
                setStatus(msg, true);
                mostrarNotificacion(msg, true);
            }
        });
    }

    if (clearBtn) {
        clearBtn.addEventListener('click', () => {
            reset();
        });
    }

    return { setValue, getValue, reset };
}