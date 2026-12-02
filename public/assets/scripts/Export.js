// Export.js — exporta a visão atual (filtrada e ordenada) da tabela de chamados para Excel (.xlsx) e PDF

    const EXPORT_COLUMNS = [
        { key: 'chave',       header: 'Chave' },
        { key: 'resumo',      header: 'Resumo' },
        { key: 'relator',     header: 'Relator' },
        { key: 'setor',       header: 'Setor' },
        { key: 'prioridade',  header: 'Prioridade' },
        { key: 'resolucao',   header: 'Resolução' },
        { key: 'criado',      header: 'Criado em' },
        { key: 'atualizado',  header: 'Atualizado em' }
    ];

    function formatDateBr(d) {
        return d && d.includes('-') ? d.split('-').reverse().join('/') : (d || '');
    }

    function getExportRows() {
        return currentRows.map(i => ({
            chave: i.chave || '',
            resumo: i.resumo || '',
            relator: i.relator || '',
            setor: i.setor && i.setor.trim() ? i.setor : 'Não informado',
            prioridade: i.prioridade || '',
            resolucao: i.resolucao || '',
            criado: formatDateBr(i.criado),
            atualizado: formatDateBr(i.atualizado)
        }));
    }

    function getExportFileBaseName() {
        const periodo = (config.mes ? `${config.mes}_${config.ano}` : 'chamados')
            .toString().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
        return `chamados_filtrados_${periodo || 'periodo'}`;
    }

    function exportToExcel() {
        if (!currentRows.length) { alert('Não há chamados na visão atual para exportar.'); return; }
        if (typeof XLSX === 'undefined') { alert('Não foi possível carregar a biblioteca de exportação para Excel. Verifique sua conexão e tente novamente.'); return; }
        try {
            const rows = getExportRows();
            const worksheetData = [EXPORT_COLUMNS.map(c => c.header)]
                .concat(rows.map(r => EXPORT_COLUMNS.map(c => r[c.key])));
            const ws = XLSX.utils.aoa_to_sheet(worksheetData);
            ws['!cols'] = [{ wch: 12 }, { wch: 50 }, { wch: 22 }, { wch: 18 }, { wch: 12 }, { wch: 18 }, { wch: 12 }, { wch: 14 }];
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'Chamados');
            XLSX.writeFile(wb, `${getExportFileBaseName()}.xlsx`);
        } catch (err) {
            console.error('Erro ao exportar Excel:', err);
            alert('Ocorreu um erro ao gerar o arquivo Excel.');
        }
    }

    function exportToPdf() {
        if (!currentRows.length) { alert('Não há chamados na visão atual para exportar.'); return; }
        if (typeof window.jspdf === 'undefined') { alert('Não foi possível carregar a biblioteca de exportação para PDF. Verifique sua conexão e tente novamente.'); return; }
        try {
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
            const rows = getExportRows();

            doc.setFontSize(14);
            doc.setTextColor(13, 85, 51);
            doc.text('Jira Chamados - Serttel', 40, 36);

            doc.setFontSize(9);
            doc.setTextColor(90, 114, 104);
            const periodoTexto = config.mes ? `Período: ${config.mes}/${config.ano}` : 'Período: não selecionado';
            doc.text(`${periodoTexto}  |  Total na visão atual: ${rows.length} chamado(s)  |  Gerado em ${new Date().toLocaleString('pt-BR')}`, 40, 52);

            doc.autoTable({
                startY: 66,
                head: [EXPORT_COLUMNS.map(c => c.header)],
                body: rows.map(r => EXPORT_COLUMNS.map(c => r[c.key])),
                styles: { fontSize: 8, cellPadding: 5, overflow: 'linebreak' },
                headStyles: { fillColor: [13, 85, 51], textColor: 255 },
                alternateRowStyles: { fillColor: [246, 249, 247] },
                columnStyles: {
                    0: { cellWidth: 55 },
                    1: { cellWidth: 220 },
                    2: { cellWidth: 100 },
                    3: { cellWidth: 85 },
                    4: { cellWidth: 60 },
                    5: { cellWidth: 90 },
                    6: { cellWidth: 55 },
                    7: { cellWidth: 55 }
                },
                margin: { left: 40, right: 40 }
            });

            doc.save(`${getExportFileBaseName()}.pdf`);
        } catch (err) {
            console.error('Erro ao exportar PDF:', err);
            alert('Ocorreu um erro ao gerar o arquivo PDF.');
        }
    }
