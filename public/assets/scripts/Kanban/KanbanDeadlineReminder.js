// Configuração do alerta no formulário do Kanban. O banco valida os mesmos limites.
const KanbanDeadlineReminder = (function () {
    'use strict';

    const $ = id => document.getElementById(id);
    const DEFAULT_HOURS = 24;
    const MAX_RECIPIENTS = 10;
    const EMAIL = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
    let original;
    let recipients = [];
    let canConfigure = false;

    function error(message, input) {
        $('kbReminderError').textContent = message;
        ['kbReminderRecipient', 'kbReminderHours', 'kbReminderEnabled'].forEach(id => $(id).removeAttribute('aria-invalid'));
        if (input) {
            input.setAttribute('aria-invalid', 'true');
            input.focus();
        }
        return null;
    }

    function render() {
        $('kbReminderRecipients').replaceChildren(...recipients.map(email => {
            const chip = document.createElement('li');
            const address = document.createElement('span');
            address.textContent = email;
            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'kb-icon-btn kb-icon-btn--danger';
            remove.textContent = '×';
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
        $('kbReminderAdd').addEventListener('click', addRecipient);
        $('kbReminderRecipient').addEventListener('keydown', event => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            addRecipient();
        });
        ['kbReminderEnabled', 'kbReminderHours', 'kbReminderRecipient'].forEach(id => {
            $(id).addEventListener('input', () => error(''));
        });
    }

    function load(task) {
        original = {
            reminderEnabled: task?.reminderEnabled || false,
            reminderHours: task?.reminderHours ?? DEFAULT_HOURS,
            reminderRecipients: task?.reminderRecipients || []
        };
        recipients = [...original.reminderRecipients];
        $('kbReminderEnabled').checked = original.reminderEnabled;
        $('kbReminderHours').value = original.reminderHours;
        $('kbReminderRecipient').value = '';
        $('kbReminderStatus').textContent = '';
        error('');
        render();
    }

    function show({ hasDueDate, privateNote }) {
        canConfigure = hasDueDate && !privateNote;
        $('kbDeadlineReminder').hidden = privateNote;
        $('kbReminderSettings').hidden = !canConfigure;
        $('kbReminderNeedsDue').hidden = hasDueDate;
        $('kbReminderRecipient').disabled = !canConfigure;
    }

    function read() {
        if (!canConfigure) return {};
        if ($('kbReminderRecipient').value.trim() && !addRecipient()) return null;
        const input = $('kbReminderHours');
        const hours = input.value === '' && !input.validity.badInput ? DEFAULT_HOURS : input.valueAsNumber;
        if (!Number.isInteger(hours) || hours < 1 || hours > 720) {
            return error('Informe uma antecedência inteira entre 1 e 720 horas.', input);
        }
        const enabled = $('kbReminderEnabled').checked;
        if (enabled && !recipients.length) return error('Adicione pelo menos um destinatário.', $('kbReminderRecipient'));
        const settings = { reminderEnabled: enabled, reminderHours: hours, reminderRecipients: [...recipients] };
        return JSON.stringify(settings) === JSON.stringify(original) ? {} : settings;
    }

    return { bind, load, show, read };
})();
