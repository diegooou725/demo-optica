// Manejo de Modales
function openModal(type) {
    const modal = document.getElementById('login-modal');
    const errObj = document.getElementById('error-message');
    
    // Reseteamos estados
    if(errObj) errObj.style.display = 'none';
    const loginForm = document.getElementById('login-form');
    if(loginForm) loginForm.reset();
    const searchForm = document.getElementById('patient-search-form');
    if(searchForm) searchForm.reset();

    // Mostramos el contenido correcto
    document.getElementById('staff-form-content').style.display = type === 'staff' ? 'block' : 'none';
    document.getElementById('patient-form-content').style.display = type === 'patient' ? 'block' : 'none';
    
    modal.style.display = 'block';
}

function closeModal() { 
    document.getElementById('login-modal').style.display = 'none'; 
}

// Cerrar si hace clic fuera del recuadro
window.onclick = (e) => { 
    if (e.target.className === 'modal') closeModal(); 
}

// INICIO DE SESIÓN STAFF
const loginForm = document.querySelector('#login-form');
if(loginForm) {
    loginForm.addEventListener('submit', (e) => {
        e.preventDefault();
        
        const btn = loginForm.querySelector('button[type="submit"]');
        const originalText = btn.innerText;
        btn.innerText = "Verificando...";
        btn.disabled = true;

        auth.signInWithEmailAndPassword(loginForm['email'].value, loginForm['password'].value)
            .then(() => {
                window.location.href = 'dashboard.html';
            })
            .catch(() => {
                const err = document.getElementById('error-message');
                err.innerText = "⚠ Correo o contraseña incorrectos. Intenta de nuevo.";
                err.style.display = 'block';
                btn.innerText = originalText;
                btn.disabled = false;
            });
    });
}

// BÚSQUEDA DE RECETA PACIENTE B2C (CON SOPORTE PARA HISTORIAL)
const patientSearch = document.querySelector('#patient-search-form');
if(patientSearch) {
    patientSearch.addEventListener('submit', (e) => {
        e.preventDefault();
        
        const btn = patientSearch.querySelector('button[type="submit"]');
        const originalText = btn.innerText;
        btn.innerText = "Buscando historial...";
        btn.disabled = true;

        const phone = document.getElementById('patient-phone').value;
        const dob = document.getElementById('patient-dob').value;
        const errObj = document.getElementById('error-message');
        errObj.style.display = 'none';
        
        // Consultar la base de datos buscando TODAS las coincidencias
        db.collection('pacientes')
            .where('telefono', '==', phone)
            .where('fecha_nacimiento', '==', dob)
            .get()
            .then(s => {
                if(!s.empty) {
                    let history = [];
                    let hasUnfinished = false;
                    let patientName = "";

                    // Recorremos todos los expedientes encontrados
                    s.forEach(doc => {
                        const p = doc.data();
                        patientName = p.nombre_completo;
                        if(p.estado_operativo === 'finalizado') {
                            history.push(p);
                        } else {
                            hasUnfinished = true;
                        }
                    });

                    // Si no hay ninguno finalizado, pero sí está en fila/proceso
                    if(history.length === 0 && hasUnfinished) {
                        errObj.innerText = "⚠ Hola " + patientName.split(' ')[0] + ", tu examen visual de esta campaña aún está en proceso o en fila. Intenta descargar la receta más tarde.";
                        errObj.style.display = 'block';
                        btn.innerText = originalText;
                        btn.disabled = false;
                        return;
                    }

                    // Si hay al menos un historial finalizado
                    if(history.length > 0) {
                        // Ordenamos el arreglo de la más reciente a la más antigua
                        history.sort((a, b) => b.fecha_examen.seconds - a.fecha_examen.seconds);
                        
                        // Guardamos el historial completo y lo mandamos al portal
                        sessionStorage.setItem('patientHistory', JSON.stringify(history));
                        window.location.href = 'portal-paciente.html';
                    } else {
                        errObj.innerText = "⚠ No se encontraron recetas finalizadas en el sistema.";
                        errObj.style.display = 'block';
                        btn.innerText = originalText;
                        btn.disabled = false;
                    }
                } else {
                    errObj.innerText = "⚠ No se encontró ningún expediente con esos datos. Verifica que el teléfono y la fecha de nacimiento sean correctos.";
                    errObj.style.display = 'block';
                    btn.innerText = originalText;
                    btn.disabled = false;
                }
            })
            .catch(error => {
                errObj.innerText = "⚠ Ocurrió un error al buscar: " + error.message;
                errObj.style.display = 'block';
                btn.innerText = originalText;
                btn.disabled = false;
            });
    });
}