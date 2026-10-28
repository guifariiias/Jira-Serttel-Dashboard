// Table.js — ordenação, paginação e renderização da tabela de chamados

    function compareRows(a, b, column) {
        if (column === 'criado' || column === 'atualizado') {
            const da = a[column] ? new Date(a[column]) : new Date(0);
            const db = b[column] ? new Date(b[column]) : new Date(0);
            return da - db;
        }
        if (column === 'prioridade') {
            const ia = priorityOrder.indexOf(a.prioridade); const ib = priorityOrder.indexOf(b.prioridade);
            return (ia === -1 ? priorityOrder.length : ia) - (ib === -1 ? priorityOrder.length : ib);
        }
        const va = (a[column] || '').toString().toLowerCase();
        const vb = (b[column] || '').toString().toLowerCase();
        return va.localeCompare(vb, 'pt-BR');
    }

    function sortRows(rows) {
        const sorted = [...rows].sort((a, b) => compareRows(a, b, sortColumn));
        return sortDirection === 'asc' ? sorted : sorted.reverse();
    }

    function updateSortIcons() {
        const columns = ['chave','resumo','relator','setor','prioridade','resolucao','criado','atualizado'];
        columns.forEach(col => {
            const el = document.getElementById(`sortIcon-${col}`);
            if (!el) return;
            if (col === sortColumn) {
                el.textContent = sortDirection === 'asc' ? '▲' : '▼';
                el.classList.add('active');
            } else {
                el.textContent = '↕';
                el.classList.remove('active');
            }
        });
    }

    function setSortColumn(column) {
        if (sortColumn === column) {
            sortDirection = sortDirection === 'asc' ? 'desc' : 'asc';
        } else {
            sortColumn = column;
            sortDirection = 'asc';
        }
        currentRows = sortRows(currentRows);
        currentPage = 1;
        updateSortIcons();
        renderTablePage();
        saveUIPrefs();
    }

    function changePageSize(val) {
        pageSize = parseInt(val);
        currentPage = 1;
        renderTablePage();
        saveUIPrefs();
    }

    function goToPage(n) {
        currentPage = n;
        renderTablePage();
        document.querySelector('.table-wrapper').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function renderTablePage() {
        const tbody = document.getElementById('tableBody');
        const bar = document.getElementById('paginationBar');
        const infoEl = document.getElementById('paginationInfo');
        const ctrlEl = document.getElementById('paginationControls');

        if (!currentRows.length) {
            tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;">Nenhum chamado encontrado.</td></tr>';
            bar.style.display = 'none';
            return;
        }

        const total = currentRows.length;
        const totalPages = Math.ceil(total / pageSize);
        if (currentPage > totalPages) currentPage = totalPages;

        const start = (currentPage - 1) * pageSize;
        const end = Math.min(start + pageSize, total);
        const pageRows = currentRows.slice(start, end);

        tbody.innerHTML = pageRows.map(i => {
            const jiraLink = `${JIRA_BASE_URL}${i.chave}`;
            return `<tr>
                <td><a href="${jiraLink}" target="_blank" rel="noopener noreferrer" class="chave-link"><i class="fas fa-external-link-alt" style="font-size:0.7rem;"></i> ${i.chave}</a></td>
                <td title="${i.resumo.replace(/"/g,'&quot;')}">${i.resumo.length>75?i.resumo.substring(0,72)+'...':i.resumo}</td>
                <td title="${i.relator.replace(/"/g,'&quot;')}">${i.relator}</td>
                <td><span class="badge-sector" title="${(i.setor&&i.setor.trim()?i.setor:'-').replace(/"/g,'&quot;')}">${i.setor&&i.setor.trim()?i.setor:'-'}</span></td>
                <td><span class="badge-priority ${config.criticalPriorities.has(i.prioridade)?'badge-critical':(i.prioridade==='Alta'?'badge-high':'')}">${i.prioridade}</span></td>
                <td title="${i.resolucao.replace(/"/g,'&quot;')}">${i.resolucao}</td>
                <td>${i.criado.split('-').reverse().join('/')}</td>
                <td>${i.atualizado.split('-').reverse().join('/')}</td>
                <td class="td-actions"><button type="button" class="btn-row-edit" data-chave="${String(i.chave).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;')}" title="Editar chamado" aria-label="Editar chamado ${String(i.chave).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;')}"><i class="fas fa-pen"></i></button></td>
            </tr>`;
        }).join('');

        infoEl.textContent = `${start + 1}–${end} de ${total} chamados`;
        bar.style.display = 'flex';

        const pages = buildPageRange(currentPage, totalPages);
        ctrlEl.innerHTML = '';

        const prev = document.createElement('button');
        prev.className = 'page-btn'; prev.innerHTML = '<i class="fas fa-chevron-left"></i>';
        prev.disabled = currentPage === 1;
        prev.onclick = () => goToPage(currentPage - 1);
        ctrlEl.appendChild(prev);

        pages.forEach(p => {
            const btn = document.createElement('button');
            if (p === '…') {
                btn.className = 'page-btn ellipsis'; btn.textContent = '…';
            } else {
                btn.className = 'page-btn' + (p === currentPage ? ' active' : '');
                btn.textContent = p;
                btn.onclick = () => goToPage(p);
            }
            ctrlEl.appendChild(btn);
        });

        const next = document.createElement('button');
        next.className = 'page-btn'; next.innerHTML = '<i class="fas fa-chevron-right"></i>';
        next.disabled = currentPage === totalPages;
        next.onclick = () => goToPage(currentPage + 1);
        ctrlEl.appendChild(next);
    }

    function buildPageRange(current, total) {
        if (total <= 7) return Array.from({length: total}, (_, i) => i + 1);
        const pages = [];
        if (current <= 4) {
            for (let i = 1; i <= 5; i++) pages.push(i);
            pages.push('…'); pages.push(total);
        } else if (current >= total - 3) {
            pages.push(1); pages.push('…');
            for (let i = total - 4; i <= total; i++) pages.push(i);
        } else {
            pages.push(1); pages.push('…');
            for (let i = current - 1; i <= current + 1; i++) pages.push(i);
            pages.push('…'); pages.push(total);
        }
        return pages;
    }
