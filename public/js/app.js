let signaturePad;
let activeCampaign = null;
let barChartInstance = null;
let doughnutChartInstance = null;

// Configuraciones Globales de Diseño para Chart.js
Chart.defaults.font.family = "'Inter', system-ui, sans-serif";
Chart.defaults.color = "#64748b";

// ==========================================
// FUNCIONES DE ALERTA PERSONALIZADAS (UI)
// ==========================================
function customAlert(message, title="Notificación") {
    return new Promise((resolve) => {
        const modal = document.getElementById('custom-alert-modal');
        document.getElementById('alert-title').innerText = title;
        document.getElementById('alert-message').innerText = message;
        const btnConfirm = document.getElementById('alert-confirm');
        const btnCancel = document.getElementById('alert-cancel');
        btnCancel.style.display = 'none';
        btnConfirm.innerText = "Aceptar";
        btnConfirm.style.background = "var(--accent)";
        modal.style.display = 'block';
        btnConfirm.onclick = () => { modal.style.display = 'none'; resolve(true); };
    });
}

function customConfirm(message, title="Confirmar Acción", isDanger=false) {
    return new Promise((resolve) => {
        const modal = document.getElementById('custom-alert-modal');
        document.getElementById('alert-title').innerText = title;
        document.getElementById('alert-message').innerText = message;
        const btnConfirm = document.getElementById('alert-confirm');
        const btnCancel = document.getElementById('alert-cancel');
        btnCancel.style.display = 'block';
        btnConfirm.innerText = "Sí, continuar";
        btnConfirm.style.background = isDanger ? "var(--danger)" : "var(--accent)";
        modal.style.display = 'block';
        btnConfirm.onclick = () => { modal.style.display = 'none'; resolve(true); };
        btnCancel.onclick = () => { modal.style.display = 'none'; resolve(false); };
    });
}

auth.onAuthStateChanged(user => {
    if (user) { checkUserRole(user.email); listenToCampaigns(); } 
    else { if(window.location.pathname.includes('dashboard.html')) window.location.href = 'index.html'; }
});

function listenToCampaigns() {
    db.collection('campañas').where('activa', '==', true).onSnapshot(s => {
        const tag = document.getElementById('active-campaign-tag');
        const statusBox = document.getElementById('campaign-status-box');
        const adminForm = document.getElementById('new-campaign-form');
        const adminActions = document.getElementById('admin-actions');
        const receptionForm = document.getElementById('reception-form-box');
        const noCampError = document.getElementById('no-campaign-error');

        if (!s.empty) {
            activeCampaign = { id: s.docs[0].id, ...s.docs[0].data() };
            if(tag) { tag.innerText = `Campaña Activa: ${activeCampaign.nombre}`; tag.style.display = 'block'; }
            if(statusBox) statusBox.innerHTML = `<h3 style="color:var(--success); margin-top:0;">En Curso: ${activeCampaign.nombre}</h3><p>Ubicación: ${activeCampaign.ubicacion}</p>`;
            if(adminForm) adminForm.style.display = 'none';
            if(adminActions) adminActions.style.display = 'block';
            if(receptionForm) receptionForm.style.display = 'block';
            if(noCampError) noCampError.style.display = 'none';
        } else {
            activeCampaign = null;
            if(tag) tag.style.display = 'none';
            if(statusBox) statusBox.innerHTML = `<h3 style="color:var(--danger); margin-top:0;">No hay campaña activa</h3><p>Por favor, inicia una nueva campaña.</p>`;
            if(adminForm) adminForm.style.display = 'block';
            if(adminActions) adminActions.style.display = 'none';
            if(receptionForm) receptionForm.style.display = 'none';
            if(noCampError) noCampError.style.display = 'block';
        }
    }, (error) => console.error("Error leyendo Firestore:", error));
}

function loadAdminCampaigns() {
    db.collection('campañas').orderBy('creada_el', 'desc').onSnapshot(s => {
        const tbody = document.getElementById('campaigns-tbody');
        if(!tbody) return;
        tbody.innerHTML = '';
        s.forEach(doc => {
            const c = doc.data();
            const status = c.activa ? '<strong style="color:var(--success)">En Curso</strong>' : '<span style="color:var(--text-muted)">Finalizada</span>';
            const fullDate = c.creada_el ? new Date(c.creada_el.toDate()).toLocaleDateString('es-MX', { year: 'numeric', month: 'long', day: 'numeric' }) : 'Desconocida';
            const location = c.ubicacion || 'General';
            const justYear = c.creada_el ? new Date(c.creada_el.toDate()).getFullYear() : new Date().getFullYear();
            
            tbody.innerHTML += `
                <tr>
                    <td><strong>${c.nombre}</strong></td>
                    <td>${location}</td>
                    <td>${fullDate}</td>
                    <td>${status}</td>
                    <td style="display:flex; gap:8px;">
                        <button class="btn-outline-small" onclick="viewCampaignPatients('${doc.id}', '${c.nombre}')">Ver Expedientes</button>
                        <button class="btn-outline-small" onclick="generateB2BReport('${doc.id}', '${c.nombre}', '${justYear}', '${fullDate}', '${location}')" style="background:var(--rep-magenta); color:white; border-color:var(--rep-magenta);">Reporte PDF</button>
                        <button class="btn-danger-small" onclick="deleteCampaign('${doc.id}', '${c.nombre}')" style="padding: 6px 12px;">Eliminar</button>
                    </td>
                </tr>
            `;
        });
    });
}

// ==========================================
// GENERADOR DE REPORTE B2B
// ==========================================
async function generateB2BReport(campId, campName, campYear, fullDate, location) {
    try {
        const snapshot = await db.collection('pacientes').where('campaña_id', '==', campId).where('estado_operativo', '==', 'finalizado').get();
        if (snapshot.empty) return await customAlert("Esta campaña no tiene pacientes finalizados.", "Reporte Vacío");

        let totalEvaluados = snapshot.size;
        let contAmetropias = { "Emétrope": 0, "Astigmatismo": 0, "Miopía con Astigmatismo": 0, "Miopía": 0, "Presbicia": 0, "Hipermetropía": 0 };
        let compraronLentes = 0; let noCompraron = 0; let noNecesita = 0;
        let pacientesRiesgo = []; let todosPacientes = [];

        snapshot.forEach(doc => {
            const p = doc.data(); todosPacientes.push(p);
            const diag = p.diagnostico_ametropias || [];

            if (diag.length === 0 || diag.includes('Emétrope')) { contAmetropias["Emétrope"]++; } 
            else {
                const hasMiopia = diag.includes('Miopía'); const hasAstig = diag.includes('Astigmatismo');
                if (hasMiopia && hasAstig) contAmetropias["Miopía con Astigmatismo"]++;
                else if (hasMiopia) contAmetropias["Miopía"]++;
                else if (hasAstig) contAmetropias["Astigmatismo"]++;
                if (diag.includes('Presbicia')) contAmetropias["Presbicia"]++;
                if (diag.includes('Hipermetropía')) contAmetropias["Hipermetropía"]++;
            }

            if(p.adquirio_lentes === 'Si') { compraronLentes++; } 
            else if(p.adquirio_lentes === 'No Necesita') { noNecesita++; } 
            else if(p.adquirio_lentes === 'No') { noCompraron++; pacientesRiesgo.push(p); }
        });

        // Llenar Textos
        document.getElementById('rep-company').innerText = campName;
        document.getElementById('rep-date').innerText = fullDate;
        document.getElementById('rep-loc').innerText = location;
        document.getElementById('rep-company-2').innerText = campName;
        document.getElementById('rep-total-eval').innerText = totalEvaluados;

        let requierenLentes = compraronLentes + noCompraron;
        document.getElementById('rep-req-lentes').innerText = requierenLentes;
        document.getElementById('rep-compraron').innerText = compraronLentes;
        document.getElementById('rep-pendientes').innerText = noCompraron;

        // Lista Riesgo
        const riskUl = document.getElementById('rep-risk-list'); riskUl.innerHTML = '';
        if (pacientesRiesgo.length > 0) {
            pacientesRiesgo.forEach(p => {
                let dText = p.diagnostico_ametropias ? p.diagnostico_ametropias.join(', ') : '-';
                riskUl.innerHTML += `<li style="margin-bottom:8px;"><strong>Exp: ${p.id_empleado}</strong> - ${p.nombre_completo} <span style="color:#b91c1c; font-size:0.9rem;">(${dText})</span></li>`;
            });
        } else {
            riskUl.innerHTML = '<li style="color: var(--success); font-weight:bold; list-style:none;">Excelente. Ningún colaborador diagnosticado quedó sin protección visual.</li>';
        }

        // Tabla General
        const genTable = document.getElementById('rep-general-table'); genTable.innerHTML = '';
        todosPacientes.forEach((p, index) => {
            let dText = p.diagnostico_ametropias && p.diagnostico_ametropias.length > 0 ? p.diagnostico_ametropias.join(', ') : 'Sano';
            let statusCompra = p.adquirio_lentes;
            if(statusCompra === 'Si') statusCompra = '<span style="color:var(--success);font-weight:bold;">Adquirió Lentes</span>';
            else if(statusCompra === 'No') statusCompra = '<span style="color:var(--danger);font-weight:bold;">Pendiente (Riesgo)</span>';
            else statusCompra = '<span style="color:var(--text-muted);">-</span>';
            genTable.innerHTML += `<tr><td>${index + 1}</td><td><strong>${p.id_empleado}</strong></td><td>${p.nombre_completo}</td><td>${dText}</td><td>${statusCompra}</td></tr>`;
        });

        // Cajas KPI
        const summaryDiv = document.getElementById('diagnostics-summary'); summaryDiv.innerHTML = '';
        const cardColors = { "Emétrope": "#10b981", "Astigmatismo": "#8b5cf6", "Miopía con Astigmatismo": "#ec4899", "Miopía": "#facc15", "Presbicia": "#06b6d4", "Hipermetropía": "#34d399" };
        for (const [key, value] of Object.entries(contAmetropias)) {
            summaryDiv.innerHTML += `<div class="kpi-card" style="border-top: 4px solid ${cardColors[key]};"><p class="kpi-label">${key}</p><p class="kpi-value" style="color: ${cardColors[key]};">${value}</p></div>`;
        }

        if(barChartInstance) barChartInstance.destroy();
        if(doughnutChartInstance) doughnutChartInstance.destroy();

        // Gráficas SIN ANIMACIÓN (Evita que se congele el PDF)
        const ctxBar = document.getElementById('barChartDiagnosticos').getContext('2d');
        barChartInstance = new Chart(ctxBar, {
            type: 'bar',
            data: { labels: Object.keys(contAmetropias), datasets: [{ data: Object.values(contAmetropias), backgroundColor: Object.values(cardColors), borderRadius: 8, barPercentage: 0.7 }] },
            options: { animation: false, responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { grid: { display: false } }, y: { grid: { borderDash: [5, 5], color: '#e2e8f0' }, beginAtZero: true, ticks: { stepSize: 1 } } } }
        });

        const ctxDoughnut = document.getElementById('doughnutChartVentas').getContext('2d');
        doughnutChartInstance = new Chart(ctxDoughnut, {
            type: 'doughnut',
            data: { labels: ['Protegidos (Adquirieron)', 'En Riesgo (No Adquirieron)'], datasets: [{ data: [compraronLentes, noCompraron], backgroundColor: ['#10b981', '#ef4444'], borderWidth: 0 }] },
            options: { animation: false, responsive: true, maintainAspectRatio: false, cutout: '75%', plugins: { legend: { position: 'bottom' } } }
        });

        document.getElementById('b2b-report-modal').style.display = 'block';
        document.getElementById('b2b-report-modal').setAttribute('data-campname', campName);
        document.getElementById('b2b-report-modal').setAttribute('data-campyear', campYear);

    } catch (error) { await customAlert("Error al generar el reporte: " + error.message, "Error"); }
}

// ==============================================================
// TRUCO MAESTRO: IMPRESIÓN NATIVA CON NOMBRE AUTOMÁTICO
// ==============================================================
function downloadB2BReport() {
    const modal = document.getElementById('b2b-report-modal');
    const campName = modal.getAttribute('data-campname').toLowerCase().replace(/ /g, '-');
    const year = modal.getAttribute('data-campyear');
    
    const btnDownload = document.getElementById('btn-download-pdf');
    const originalText = btnDownload.innerText;
    btnDownload.innerText = "Preparando PDF...";
    btnDownload.disabled = true;

    // Timeout para asegurar que las gráficas y SVG's ya están en el DOM antes de imprimir
    setTimeout(() => {
        const originalTitle = document.title;
        document.title = `reporte-${campName}-${year}`;
        
        window.print();
        
        document.title = originalTitle;
        btnDownload.innerText = originalText;
        btnDownload.disabled = false;
    }, 500); 
}
// ==============================================================

async function deleteCampaign(id, nombre) {
    const isConfirmed = await customConfirm(`¿Seguro de ELIMINAR la campaña "${nombre}"? Esta acción es irreversible.`, "Eliminar Campaña", true);
    if(isConfirmed) {
        try { await db.collection('campañas').doc(id).delete(); await customAlert("Campaña eliminada correctamente.", "Éxito"); } 
        catch(error) { await customAlert("Error: " + error.message, "Error"); }
    }
}

function viewCampaignPatients(campId, campName) {
    document.getElementById('admin-modal-title').innerText = `Expedientes: ${campName}`;
    document.getElementById('admin-patients-modal').style.display = 'block';
    
    db.collection('pacientes').where('campaña_id', '==', campId).onSnapshot(s => {
        const tbody = document.getElementById('patients-tbody');
        tbody.innerHTML = '';
        if(s.empty) { tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;">No hay pacientes registrados.</td></tr>'; return; }

        s.forEach(doc => {
            const p = doc.data();
            const statusMap = {
                'en_espera': '<span style="color:#d97706; font-weight:bold;">En Fila</span>',
                'pausado': '<span style="color:#ef4444; font-weight:bold;">En Pausa</span>',
                'en_consulta': '<span style="color:var(--accent); font-weight:bold;">En Consulta</span>',
                'finalizado': '<span style="color:var(--success); font-weight:bold;">Completado</span>'
            };
            const adquiere = p.adquirio_lentes === 'Si' ? '✅ Sí' : (p.adquirio_lentes === 'No Necesita' ? '-' : '❌ No');
            
            tbody.innerHTML += `
                <tr>
                    <td><strong class="clickable-name" onclick="viewPatientRecord('${doc.id}')">${p.nombre_completo}</strong></td>
                    <td>${p.id_empleado}</td>
                    <td>${statusMap[p.estado_operativo] || p.estado_operativo}</td>
                    <td>${adquiere}</td>
                </tr>
            `;
        });
    });
}

// Admin: Expediente Individual
async function viewPatientRecord(patientId) {
    try {
        const docSnap = await db.collection('pacientes').doc(patientId).get();
        if(docSnap.exists) {
            const p = docSnap.data();
            const recordContent = document.getElementById('record-content');
            
            const antecedentes = p.antecedentes && p.antecedentes.length > 0 ? p.antecedentes.join(", ") : "Ninguno registrado";
            const ametropias = p.diagnostico_ametropias && p.diagnostico_ametropias.length > 0 ? p.diagnostico_ametropias.join(", ") : "Ninguna detectada";
            const fechaFin = p.fecha_examen ? new Date(p.fecha_examen.toDate()).toLocaleString() : "Pendiente de finalización";

            let html = `
                <div class="print-header">
                    <div>
                        <h2 style="margin:0; color:#0f172a; font-size: 24px;">Digital Core <span style="color:#2563eb; font-weight:400;">| Salud Visual</span></h2>
                        <p style="margin:0; color:#64748b; font-size: 14px;">Expediente Clínico Individual</p>
                    </div>
                    <div style="text-align: right;">
                        <h3 style="margin:0; color:#0f172a;">FICHA DEL PACIENTE</h3>
                        <p style="margin:0; font-size:12px;"><strong>Campaña:</strong> ${p.campaña_nombre || 'General'}</p>
                        <p style="margin:0; font-size:12px;"><strong>Folio:</strong> ${patientId.substring(0,8).toUpperCase()}</p>
                    </div>
                </div>

                <div class="print-box" style="background: #f8fafc; padding: 15px; border-radius: 8px; margin-bottom: 15px; border: 1px solid var(--border);">
                    <h3 style="margin-top:0; color:var(--accent); border-bottom:1px solid #cbd5e1; padding-bottom:5px;">Datos del Paciente</h3>
                    <div style="display:flex; justify-content: space-between; flex-wrap:wrap; gap:10px;">
                        <p style="margin:5px 0; min-width:200px;"><strong>Nombre:</strong> ${p.nombre_completo}</p>
                        <p style="margin:5px 0; min-width:150px;"><strong>ID / Nómina:</strong> ${p.id_empleado}</p>
                        <p style="margin:5px 0; min-width:150px;"><strong>Teléfono:</strong> ${p.telefono}</p>
                    </div>
                    <p style="margin:5px 0; margin-top:10px;"><strong>Antecedentes:</strong> <span style="color:var(--danger);">${antecedentes}</span></p>
                </div>
            `;

            if(p.estado_operativo === 'finalizado') {
                html += `
                <div class="print-box" style="background: #ffffff; padding: 15px; border-radius: 8px; border: 1px solid var(--border);">
                    <h3 style="margin-top:0; color:var(--accent); border-bottom:1px solid #cbd5e1; padding-bottom:5px;">Evaluación Optométrica</h3>
                    <p style="margin:10px 0;"><strong>Diagnóstico:</strong> <span style="color:var(--primary); font-weight:bold;">${ametropias}</span></p>
                    
                    <h4 style="margin-bottom: 8px; font-size:14px;">Receta Optométrica Final</h4>
                    <table class="data-table" style="margin-bottom: 15px; width: 100%;">
                        <tr><th>Ojo</th><th>Esf</th><th>Cil</th><th>Eje</th><th>Add</th></tr>
                        <tr><td><strong>Derecho (OD)</strong></td><td>${p.od_esf||'-'}</td><td>${p.od_cil||'-'}</td><td>${p.od_eje||'-'}</td><td>${p.od_adi||'-'}</td></tr>
                        <tr><td><strong>Izquierdo (OI)</strong></td><td>${p.oi_esf||'-'}</td><td>${p.oi_cil||'-'}</td><td>${p.oi_eje||'-'}</td><td>${p.oi_adi||'-'}</td></tr>
                    </table>

                    <div style="background:#f1f5f9; padding:10px; border-radius:6px; margin-top:15px;">
                        <p style="margin:5px 0;"><strong>Lentes Recomendados / Adquiridos:</strong> ${p.modelo_lente || 'Ninguno especificado'}</p>
                        <p style="margin:5px 0;"><strong>Observaciones del Médico:</strong> ${p.observaciones || 'Sin observaciones'}</p>
                    </div>
                    
                    <div style="margin-top: 30px; text-align: right; font-size: 12px; color: #64748b;">
                        <p style="margin:0;"><strong>Fecha y Hora de Finalización:</strong> ${fechaFin}</p>
                        <p style="margin:0;">Firma de Conformidad en Base de Datos Digital Core.</p>
                    </div>
                </div>
                `;
            } else {
                html += `<div style="background: #fffbe8; padding: 15px; border-radius: 12px; border: 1px solid #fde047; text-align:center;"><p style="color:#854d0e; font-weight:bold; margin:0;">El paciente aún no finaliza su consulta.</p></div>`;
            }

            recordContent.innerHTML = html;
            
            // Guardamos el nombre para que el window.print() de abajo lo tome
            document.getElementById('patient-record-modal').setAttribute('data-patientname', p.nombre_completo);
            
            document.getElementById('patient-record-modal').style.display = 'block';
        }
    } catch(e) { await customAlert("Error al cargar el expediente: " + e.message, "Error"); }
}

const campForm = document.getElementById('new-campaign-form');
if(campForm) {
    campForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = campForm.querySelector('button[type="submit"]');
        const txt = btn.innerText; btn.innerText = "Creando..."; btn.disabled = true;
        const data = { nombre: document.getElementById('camp-name').value, ubicacion: document.getElementById('camp-loc').value, fecha_inicio: document.getElementById('camp-start').value, activa: true, creada_el: firebase.firestore.FieldValue.serverTimestamp() };
        try { await db.collection('campañas').add(data); await customAlert("¡Campaña iniciada y lista para recibir registros!", "Éxito"); campForm.reset(); } 
        catch (err) { await customAlert(`Error: ${err.message}`, "Error"); } finally { btn.innerText = txt; btn.disabled = false; }
    });
}

async function closeCampaign() {
    if(!activeCampaign) return;
    const isConfirmed = await customConfirm("¿Deseas finalizar la campaña actual? Se cerrará el flujo de nuevos pacientes.", "Finalizar Campaña");
    if(isConfirmed) {
        try { await db.collection('campañas').doc(activeCampaign.id).update({ activa: false }); await customAlert("Campaña finalizada correctamente.", "Éxito"); } 
        catch (err) { await customAlert("Error: " + err.message, "Error"); }
    }
}

function checkUserRole(email) {
    db.collection('usuarios').where('email', '==', email.toLowerCase()).get().then(s => {
        if (!s.empty) {
            const u = s.docs[0].data();
            document.getElementById('user-welcome').innerText = `Bienvenido, ${u.nombre}`;
            document.getElementById('role-selection').style.display = 'block';
            if (u.rol === 'admin') { document.getElementById('btn-reception').style.display = 'block'; document.getElementById('btn-optometry').style.display = 'block'; document.getElementById('btn-admin').style.display = 'block'; } 
            else if (u.rol === 'asistente') { document.getElementById('btn-reception').style.display = 'block'; } 
            else if (u.rol === 'optometra') { document.getElementById('btn-optometry').style.display = 'block'; }
        }
    }).catch(err => console.error("Error obteniendo rol:", err));
}

// Recepción
const regForm = document.getElementById('patient-reg-form');
if(regForm) {
    regForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if(!activeCampaign) return await customAlert("Debes iniciar una campaña en el módulo de Administrador antes de registrar.", "Operación Bloqueada"); 
        if(signaturePad.isEmpty()) return await customAlert("La firma de consentimiento del paciente es obligatoria.", "Firma Requerida");
        
        const btn = regForm.querySelector('button[type="submit"]'); btn.innerText = "Guardando..."; btn.disabled = true;

        let antArray = Array.from(document.querySelectorAll('input[name="ant"]:checked')).map(cb => cb.value);
        const otroAnt = document.getElementById('ant-otro').value.trim();
        if(otroAnt !== "") antArray.push(otroAnt);

        const d = {
            campaña_id: activeCampaign.id,
            campaña_nombre: activeCampaign.nombre,
            nombre_completo: document.getElementById('reg-name').value,
            id_empleado: document.getElementById('reg-id').value,
            telefono: document.getElementById('reg-phone').value,
            fecha_nacimiento: document.getElementById('reg-dob').value,
            antecedentes: antArray, firma: signaturePad.toDataURL(),
            estado_operativo: 'en_espera', fecha_registro: firebase.firestore.FieldValue.serverTimestamp()
        };

        try { await db.collection('pacientes').add(d); await customAlert("Paciente registrado y enviado exitosamente a la sala de espera.", "Registro Completado"); regForm.reset(); signaturePad.clear(); } 
        catch (err) { await customAlert("Error: " + err.message, "Error de Sistema"); } finally { btn.innerText = "Registrar y Enviar a Sala de Espera"; btn.disabled = false; }
    });
}

// Fila Virtual
function loadQueue() {
    db.collection('pacientes')
      .where('campaña_id', '==', activeCampaign ? activeCampaign.id : '')
      .where('estado_operativo', 'in', ['en_espera', 'pausado'])
      .onSnapshot(s => {
        const l = document.getElementById('waiting-list'); l.innerHTML = '';
        if(s.empty) { l.innerHTML = '<p style="color:var(--text-muted); text-align:center;">No hay pacientes en espera.</p>'; return; }
        
        s.forEach(doc => {
            const p = doc.data();
            const isPaused = p.estado_operativo === 'pausado';
            const badge = isPaused ? '<span style="background:var(--danger); color:white; padding:3px 8px; border-radius:6px; font-size:0.75rem; font-weight: bold; white-space: nowrap; flex-shrink: 0;">EN PAUSA</span>' : '';
            
            const d = document.createElement('div');
            d.className = 'patient-ticket fade-in';
            if(isPaused) d.style.borderLeft = "4px solid var(--danger)";

            d.innerHTML = `
                <div style="flex: 1; min-width: 0; padding-right: 15px;">
                    <div style="display: flex; align-items: center; gap: 8px; flex-wrap: nowrap; overflow: hidden;">
                        <strong style="font-size: 1.1rem; color: var(--primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block; max-width: 100%;" title="${p.nombre_completo}">${p.nombre_completo}</strong>
                        ${badge}
                    </div>
                    <small style="color: var(--text-muted); display: block; margin-top: 4px;">ID Empleado: ${p.id_empleado}</small>
                </div>
                <div style="display: flex; gap: 8px; align-items: center; flex-shrink: 0;">
                    <button onclick="startExam('${doc.id}','${p.nombre_completo}')" class="btn-attend">${isPaused ? 'Continuar' : 'Llamar'}</button>
                    <button onclick="deletePatientFromQueue('${doc.id}', '${p.nombre_completo}')" class="btn-danger-small" title="Eliminar paciente" style="padding: 0; width: 35px; height: 35px; border-radius: 50%; border: 2px solid var(--danger); font-size: 14px;">✖</button>
                </div>
            `;
            l.appendChild(d);
        });
    });
}

async function deletePatientFromQueue(id, nombre) {
    const isConfirmed = await customConfirm(`¿Estás seguro de sacar de la fila y eliminar todos los datos iniciales de "${nombre}"?`, "Eliminar de Fila", true);
    if(isConfirmed) {
        try { await db.collection('pacientes').doc(id).delete(); } 
        catch(err) { await customAlert("Error al eliminar: " + err.message, "Error"); }
    }
}

// INICIO DE EXAMEN
async function startExam(id, nombre) {
    const currentId = document.getElementById('current-patient-id').value;
    
    if (currentId && currentId !== id) { await pauseExam(); }

    document.getElementById('current-patient-id').value = id;
    document.getElementById('current-patient-info').innerText = "Paciente en consultorio: " + nombre;
    
    const form = document.getElementById('clinical-exam-form');
    form.reset(); 

    try {
        const docSnap = await db.collection('pacientes').doc(id).get();
        if(docSnap.exists) {
            const p = docSnap.data();
            if(p.diagnostico_ametropias) {
                p.diagnostico_ametropias.forEach(val => {
                    const cb = form.querySelector(`input[name="ametr"][value="${val}"]`);
                    if(cb) cb.checked = true;
                });
            }
            if(p.ant_od_esf) document.getElementById('old-od-esf').value = p.ant_od_esf;
            if(p.ant_od_cil) document.getElementById('old-od-cil').value = p.ant_od_cil;
            if(p.ant_od_eje) document.getElementById('old-od-eje').value = p.ant_od_eje;
            if(p.ant_od_adi) document.getElementById('old-od-adi').value = p.ant_od_adi;
            if(p.ant_oi_esf) document.getElementById('old-oi-esf').value = p.ant_oi_esf;
            if(p.ant_oi_cil) document.getElementById('old-oi-cil').value = p.ant_oi_cil;
            if(p.ant_oi_eje) document.getElementById('old-oi-eje').value = p.ant_oi_eje;
            if(p.ant_oi_adi) document.getElementById('old-oi-adi').value = p.ant_oi_adi;
            
            if(p.od_esf) document.getElementById('od-esf').value = p.od_esf;
            if(p.od_cil) document.getElementById('od-cil').value = p.od_cil;
            if(p.od_eje) document.getElementById('od-eje').value = p.od_eje;
            if(p.od_adi) document.getElementById('od-adi').value = p.od_adi;
            if(p.oi_esf) document.getElementById('oi-esf').value = p.oi_esf;
            if(p.oi_cil) document.getElementById('oi-cil').value = p.oi_cil;
            if(p.oi_eje) document.getElementById('oi-eje').value = p.oi_eje;
            if(p.oi_adi) document.getElementById('oi-adi').value = p.oi_adi;

            if(p.adquirio_lentes) {
                const rb = form.querySelector(`input[name="adquirio"][value="${p.adquirio_lentes}"]`);
                if(rb) rb.checked = true;
            }
            if(p.modelo_lente) document.getElementById('modelo-lente').value = p.modelo_lente;
            if(p.observaciones) document.getElementById('obs-clinicas').value = p.observaciones;
        }
    } catch(e) { console.error("Error al pre-cargar datos:", e); }

    document.getElementById('exam-panel').style.display = 'block';
    db.collection('pacientes').doc(id).update({ estado_operativo: 'en_consulta' });
}

// PAUSAR / BORRADOR
async function pauseExam() {
    const id = document.getElementById('current-patient-id').value;
    if(!id) return;

    const ametropiasArr = Array.from(document.querySelectorAll('input[name="ametr"]:checked')).map(cb => cb.value);
    const seleccionAdquirio = document.querySelector('input[name="adquirio"]:checked');

    const d = {
        diagnostico_ametropias: ametropiasArr,
        ant_od_esf: document.getElementById('old-od-esf').value, ant_od_cil: document.getElementById('old-od-cil').value,
        ant_od_eje: document.getElementById('old-od-eje').value, ant_od_adi: document.getElementById('old-od-adi').value,
        ant_oi_esf: document.getElementById('old-oi-esf').value, ant_oi_cil: document.getElementById('old-oi-cil').value,
        ant_oi_eje: document.getElementById('old-oi-eje').value, ant_oi_adi: document.getElementById('old-oi-adi').value,
        od_esf: document.getElementById('od-esf').value, od_cil: document.getElementById('od-cil').value,
        od_eje: document.getElementById('od-eje').value, od_adi: document.getElementById('od-adi').value,
        oi_esf: document.getElementById('oi-esf').value, oi_cil: document.getElementById('oi-cil').value,
        oi_eje: document.getElementById('oi-eje').value, oi_adi: document.getElementById('oi-adi').value,
        adquirio_lentes: seleccionAdquirio ? seleccionAdquirio.value : null,
        modelo_lente: document.getElementById('modelo-lente').value,
        observaciones: document.getElementById('obs-clinicas').value,
        estado_operativo: 'pausado' 
    };

    try {
        await db.collection('pacientes').doc(id).update(d);
        document.getElementById('current-patient-id').value = ''; 
        document.getElementById('exam-panel').style.display = 'none';
        document.getElementById('clinical-exam-form').reset();
    } catch (error) { console.error("Error al pausar automáticamente: " + error.message); }
}

// FINALIZAR CONSULTA
const clinicalForm = document.getElementById('clinical-exam-form');
if(clinicalForm) {
    clinicalForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const seleccionAdquirio = document.querySelector('input[name="adquirio"]:checked');
        if(!seleccionAdquirio) return await customAlert("Por favor, selecciona si el paciente adquirió o no lentes para continuar.", "Dato Faltante");

        const btn = clinicalForm.querySelector('button[type="submit"]');
        btn.innerText = "Guardando..."; btn.disabled = true;

        const id = document.getElementById('current-patient-id').value;
        const ametropiasArr = Array.from(document.querySelectorAll('input[name="ametr"]:checked')).map(cb => cb.value);

        const d = {
            diagnostico_ametropias: ametropiasArr,
            ant_od_esf: document.getElementById('old-od-esf').value, ant_od_cil: document.getElementById('old-od-cil').value,
            ant_od_eje: document.getElementById('old-od-eje').value, ant_od_adi: document.getElementById('old-od-adi').value,
            ant_oi_esf: document.getElementById('old-oi-esf').value, ant_oi_cil: document.getElementById('old-oi-cil').value,
            ant_oi_eje: document.getElementById('old-oi-eje').value, ant_oi_adi: document.getElementById('old-oi-adi').value,
            od_esf: document.getElementById('od-esf').value, od_cil: document.getElementById('od-cil').value,
            od_eje: document.getElementById('od-eje').value, od_adi: document.getElementById('od-adi').value,
            oi_esf: document.getElementById('oi-esf').value, oi_cil: document.getElementById('oi-cil').value,
            oi_eje: document.getElementById('oi-eje').value, oi_adi: document.getElementById('oi-adi').value,
            adquirio_lentes: seleccionAdquirio.value,
            modelo_lente: document.getElementById('modelo-lente').value,
            observaciones: document.getElementById('obs-clinicas').value,
            estado_operativo: 'finalizado',
            fecha_examen: firebase.firestore.FieldValue.serverTimestamp()
        };

        try {
            await db.collection('pacientes').doc(id).update(d);
            await customAlert("Expediente finalizado con éxito. El paciente ya puede ver su receta en el portal.", "Consulta Terminada");
            document.getElementById('current-patient-id').value = ''; 
            document.getElementById('exam-panel').style.display = 'none';
            clinicalForm.reset();
        } catch (error) { await customAlert("Error al finalizar: " + error.message, "Error"); } 
        finally { btn.innerText = "✔ Guardar y Finalizar"; btn.disabled = false; }
    });
}

// BOTÓN VOLVER (Navegación segura con auto-pausa)
async function backToRoles() { 
    const currentId = document.getElementById('current-patient-id')?.value;
    if (currentId) {
        await pauseExam();
    }
    location.reload(); 
}

function showModule(m) {
    document.getElementById('role-selection').style.display = 'none';
    const mods = ['module-reception', 'module-optometry', 'module-admin'];
    mods.forEach(id => document.getElementById(id).style.display = 'none');
    document.getElementById('module-' + m).style.display = 'block';
    
    if(m === 'reception') initSignature();
    if(m === 'optometry') loadQueue();
    if(m === 'admin') loadAdminCampaigns();
}

function initSignature() {
    const c = document.getElementById('signature-pad');
    if(c) {
        const r = Math.max(window.devicePixelRatio || 1, 1);
        c.width = c.offsetWidth * r; c.height = c.offsetHeight * r;
        c.getContext("2d").scale(r, r);
        signaturePad = new SignaturePad(c);
    }
}

function clearSignature() { if(signaturePad) signaturePad.clear(); }
function logout() { auth.signOut().then(() => window.location.href = 'index.html'); }

// Modificamos el evento nativo window.print para los expedientes individuales de Admin
const originalPrint = window.print;
window.print = function() {
    const isIndividualRecord = document.getElementById('patient-record-modal') && document.getElementById('patient-record-modal').style.display === 'block';
    const originalTitle = document.title;
    
    if(isIndividualRecord) {
        const pName = document.getElementById('patient-record-modal').getAttribute('data-patientname');
        document.title = `expediente-${pName.toLowerCase().replace(/ /g, '-')}`;
    }
    
    originalPrint();
    document.title = originalTitle;
}