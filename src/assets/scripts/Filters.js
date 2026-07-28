// Filters.js — aplicação dos filtros ativos aos dados e preenchimento dos selects de filtro

    function getFilteredData() {
        let relVal = document.getElementById('filterRelator').value;
        let setVal = document.getElementById('filterSetor').value;
        let priVal = document.getElementById('filterPrioridade').value;
        let resVal = document.getElementById('filterResolucao').value;
        let search = document.getElementById('searchText').value.toLowerCase();
        let filtered = allIssues.filter(i=>{
            if(relVal!=='all' && i.relator!==relVal) return false;
            if(priVal!=='all' && i.prioridade!==priVal) return false;
            if(resVal!=='all' && i.resolucao!==resVal) return false;
            if(search && !i.resumo.toLowerCase().includes(search) && !i.chave.toLowerCase().includes(search)) return false;
            let s = i.setor && i.setor.trim()!=='' ? i.setor : 'Não informado';
            return activeSectors.get(s)===true;
        });
        if(setVal!=='all') filtered = filtered.filter(i=>{
            let s = i.setor && i.setor.trim()!=='' ? i.setor : 'Não informado';
            return s===setVal;
        });
        return filtered;
    }

    // Aplica apenas os filtros de seleção/busca (sem o toggle de setores do gráfico de pizza).
    // Usado para comparar o período atual com outro conjunto de chamados (ex: mês anterior),
    // que pode ter setores diferentes dos que estão ativos/inativos na visão atual.
    function getSelectFilteredIssues(issues) {
        let relVal = document.getElementById('filterRelator').value;
        let setVal = document.getElementById('filterSetor').value;
        let priVal = document.getElementById('filterPrioridade').value;
        let resVal = document.getElementById('filterResolucao').value;
        let search = document.getElementById('searchText').value.toLowerCase();
        return issues.filter(i=>{
            if(relVal!=='all' && i.relator!==relVal) return false;
            if(setVal!=='all'){ let s = i.setor && i.setor.trim()!=='' ? i.setor : 'Não informado'; if(s!==setVal) return false; }
            if(priVal!=='all' && i.prioridade!==priVal) return false;
            if(resVal!=='all' && i.resolucao!==resVal) return false;
            if(search && !i.resumo.toLowerCase().includes(search) && !i.chave.toLowerCase().includes(search)) return false;
            return true;
        });
    }

    function populateFilters() {
        let relSel = document.getElementById('filterRelator'), setSel = document.getElementById('filterSetor'), priSel = document.getElementById('filterPrioridade'), resSel = document.getElementById('filterResolucao');
        relSel.innerHTML = '<option value="all">Todos os relatores</option>';
        setSel.innerHTML = '<option value="all">Todos os setores</option>';
        priSel.innerHTML = '<option value="all">Todas</option>';
        resSel.innerHTML = '<option value="all">Todas</option>';
        if(!allIssues.length) return;
        [...new Set(allIssues.map(i=>i.relator))].sort().forEach(r=>{let o=document.createElement('option');o.value=r;o.textContent=r;relSel.appendChild(o);});
        let setoresNomeados = [...new Set(allIssues.map(i=>i.setor).filter(s=>s&&s.trim()))].sort();
        let temSemSetor = allIssues.some(i=>!i.setor || !i.setor.trim());
        setoresNomeados.forEach(s=>{let o=document.createElement('option');o.value=s;o.textContent=s;setSel.appendChild(o);});
        if(temSemSetor){let o=document.createElement('option');o.value='Não informado';o.textContent='Não informado';setSel.appendChild(o);}
        [...new Set(allIssues.map(i=>i.prioridade))].forEach(p=>{let o=document.createElement('option');o.value=p;o.textContent=p;priSel.appendChild(o);});
        [...new Set(allIssues.map(i=>i.resolucao))].forEach(r=>{let o=document.createElement('option');o.value=r;o.textContent=r;resSel.appendChild(o);});
    }
