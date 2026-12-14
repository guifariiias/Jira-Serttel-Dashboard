const KanbanDeadlineReminder = (function () {
    'use strict';

    const $ = id => document.getElementById(id);
    const DEFAULT_HOURS = 24;
    const MAX_RECIPIENTS = 10;
    const EMAIL = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
    let original;
    let recipients = [];
    let reminderHours = DEFAULT_HOURS;
    let canConfigure = false;

    function error(message, input) {
        $('kbReminderError').textContent = message;
        $('kbReminderRecipient').removeAttribute('aria-invalid');
        if (input) {
            $('kbDeadlineDisclosure').open = true;
            input.setAttribute('aria-invalid', 'true');
            input.focus();
        }
        return null;
    }

    function syncState() {
        const state = $('kbReminderState');
        if (!canConfigure) {
            state.textContent = 'Sem prazo';
            state.dataset.state = 'off';
        } else if (!$('kbReminderEnabled').checked) {
            state.textContent = 'Desativado';
            state.dataset.state = 'off';
        } else if (!recipients.length) {
            state.textContent = 'Sem destinatário';
            state.dataset.state = 'incomplete';
        } else {
            state.textContent = 'Ativo';
            state.dataset.state = 'active';
        }
    }

    function syncPresets() {
        const presets = $('kbReminderPresets');
        presets.querySelectorAll('button').forEach(button => {
            const selected = Number(button.dataset.hours) === reminderHours;
            button.setAttribute('aria-pressed', String(selected));
        });
        $('kbReminderExisting').hidden = !!presets.querySelector('[aria-pressed="true"]');
    }

    function render() {
        const list = $('kbReminderRecipients');
        list.hidden = !recipients.length;
        $('kbReminderEmpty').hidden = !!recipients.length;
        const count = $('kbReminderRecipientCount');
        count.textContent = `${recipients.length}/${MAX_RECIPIENTS}`;
        count.setAttribute('aria-label', `${recipients.length} de ${MAX_RECIPIENTS} destinatários`);
        list.replaceChildren(...recipients.map(email => {
            const chip = document.createElement('li');
            const address = document.createElement('span');
            address.textContent = email;
            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'kb-icon-btn kb-chip-remove';
            const icon = document.createElement('span');
            icon.className = 'kb-chip-remove-icon';
            icon.setAttribute('aria-hidden', 'true');
            remove.append(icon);
            remove.setAttribute('aria-label', 'Remover ' + email);
            remove.addEventListener('click', () => {
                recipients = recipients.filter(value => value !== email);
                render();
                error('');
                $('kbReminderStatus').textContent = 'Destinatário removido.';
                $('kbReminderRecipient').focus();
            });
            chip.append(address, remove);
            return chip;
        }));
        syncState();
    }

    function addRecipient() {
        const input = $('kbReminderRecipient');
        const email = input.value.trim().toLowerCase();
        if (email.length > 254 || email.split('@')[0].length > 64 || !EMAIL.test(email)) {
            return error('Informe um endereço de e-mail válido.', input);
        }
        if (recipients.includes(email)) return error('Esse e-mail já está na lista.', input);
        if (recipients.length >= MAX_RECIPIENTS) return error('Adicione até 10 destinatários por tarefa.', input);
        recipients.push(email);
        input.value = '';
        error('');
        render();
        $('kbReminderStatus').textContent = 'Destinatário adicionado.';
        input.focus();
        return true;
    }

    function bind() {
        $('kbReminderChooseDue').addEventListener('click', () => {
            const due = $('kbTaskDue');
            due.focus();
            try { due.showPicker?.(); } catch {   }
        });
        $('kbReminderAdd').addEventListener('click', addRecipient);
        $('kbReminderRecipient').addEventListener('keydown', event => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            addRecipient();
        });
        ['kbReminderEnabled', 'kbReminderRecipient'].forEach(id => {
            $(id).addEventListener('input', () => error(''));
        });
        $('kbReminderEnabled').addEventListener('change', syncState);
        $('kbReminderPresets').addEventListener('click', event => {
            const button = event.target.closest('button[data-hours]');
            if (!button) return;
            reminderHours = Number(button.dataset.hours);
            syncPresets();
        });
    }

    function load(task) {
        original = {
            reminderEnabled: task?.reminderEnabled || false,
            reminderHours: task?.reminderHours ?? DEFAULT_HOURS,
            reminderRecipients: task?.reminderRecipients || []
        };
        recipients = [...original.reminderRecipients];
        $('kbDeadlineDisclosure').open = false;
        $('kbReminderEnabled').checked = original.reminderEnabled;
        reminderHours = original.reminderHours;
        $('kbReminderRecipient').value = '';
        $('kbReminderStatus').textContent = '';
        error('');
        render();
        syncPresets();
    }

    function show({ hasDueDate, privateNote }) {
        canConfigure = hasDueDate && !privateNote;
        $('kbDeadlineDisclosure').hidden = privateNote;
        $('kbReminderSettings').hidden = !canConfigure;
        $('kbReminderSettings').disabled = !canConfigure;
        $('kbReminderNeedsDue').hidden = hasDueDate;
        syncState();
    }

    function settings() {
        return { reminderEnabled: $('kbReminderEnabled').checked, reminderHours, reminderRecipients: [...recipients] };
    }

    function draft() {
        return canConfigure ? { ...settings(), pendingRecipient: $('kbReminderRecipient').value.trim() } : null;
    }

    function read() {
        if (!canConfigure) return {};
        if ($('kbReminderRecipient').value.trim() && !addRecipient()) return null;
        const current = settings();
        if (current.reminderEnabled && !recipients.length) return error('Adicione pelo menos um destinatário.', $('kbReminderRecipient'));
        return JSON.stringify(current) === JSON.stringify(original) ? {} : current;
    }

    return { bind, load, show, read, draft };
})();
