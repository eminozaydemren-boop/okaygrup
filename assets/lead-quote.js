/* ÖZAY GRUP: Veriler yalnızca tarayıcıda WhatsApp mesajına dönüştürülür. */
(function () {
  'use strict';
  var forms = document.querySelectorAll('form.oz-lead__form');
  var pendingForms = new WeakSet();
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
      pendingForms.add(form);
      var navigated = false;
      var fallbackTimer = null;
      var openWhatsApp = function () {
        if (navigated) return;
        navigated = true;
        if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
        // Release before leaving so Back/BFCache can submit this form again.
        pendingForms.delete(form);
        window.location.assign(destination);
      };
      try {
        if (typeof window.ozayTrack === 'function') {
          // Give the consent-aware event time to finish, without trapping the form.
          fallbackTimer = window.setTimeout(openWhatsApp, 700);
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
