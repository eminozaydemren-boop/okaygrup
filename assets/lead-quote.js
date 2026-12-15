/* ÖZAY GRUP: Veriler yalnızca tarayıcıda WhatsApp mesajına dönüştürülür. */
(function () {
  'use strict';
  var forms = document.querySelectorAll('form.oz-lead__form');
  var pendingForms = new WeakMap();
  function releaseHandoff(form) {
    var pending = pendingForms.get(form);
    if (!pending) return;
    if (pending.timer !== null) window.clearTimeout(pending.timer);
    pendingForms.delete(form);
  }
  window.addEventListener('pageshow', function (event) {
    if (!event.persisted) return;
    for (var i = 0; i < forms.length; i += 1) releaseHandoff(forms[i]);
  });
  document.addEventListener('visibilitychange', function () {
    for (var i = 0; i < forms.length; i += 1) {
      var pending = pendingForms.get(forms[i]);
      if (!pending || !pending.started) continue;
      if (document.visibilityState === 'hidden') pending.hidden = true;
      else if (document.visibilityState === 'visible' && pending.hidden) releaseHandoff(forms[i]);
    }
  });
  for (var i = 0; i < forms.length; i += 1) {
    forms[i].addEventListener('submit', function (event) {
      event.preventDefault();
      if (pendingForms.has(this)) return;
      if (!this.checkValidity()) {
        this.reportValidity();
        return;
      }
      var service = this.elements.service.value.trim();
      var region = this.elements.region.value.trim();
      var details = this.elements.details.value.trim();
      if (!service || !region) {
        this.reportValidity();
        return;
      }
      var message = [
        'Merhaba ÖZAY GRUP, keşif ve teklif almak istiyorum.',
        'Hizmet: ' + service,
        'Bölge: ' + region
      ];
      if (details) message.push('İhtiyacım: ' + details.slice(0, 600));
      var source = this.getAttribute('data-lead-source');
      if (source) message.push('İlgilendiğim sayfa: ' + source);
      var destination = 'https://wa.me/905384843479?text=' + encodeURIComponent(message.join('\n'));
      var form = this;
      var request = { started: false, hidden: false, timer: null };
      pendingForms.set(form, request);
      var openWhatsApp = function () {
        if (pendingForms.get(form) !== request || request.started) return;
        request.started = true;
        if (request.timer !== null) window.clearTimeout(request.timer);
        // Keep the lock until a real return, or allow retry if navigation fails.
        try { window.location.assign(destination); } catch (error) { releaseHandoff(form); }
      };
      try {
        if (typeof window.ozayTrack === 'function') {
          // Give the consent-aware event time to finish, without trapping the form.
          request.timer = window.setTimeout(openWhatsApp, 700);
          if (!window.ozayTrack('whatsapp_quote_opened', { service: service, form_type: 'quick' }, openWhatsApp)) openWhatsApp();
        } else {
          openWhatsApp();
        }
      } catch (error) {
        openWhatsApp();
      }
    });
  }
}());
