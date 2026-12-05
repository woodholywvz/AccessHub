import { cities } from './discover.mjs';
import { t, local } from './i18n.mjs';
import { icon, placeLink } from './ui.mjs';

let sdkPromise;
function sdk() {
  if (window.mapgl?.Map) return Promise.resolve(window.mapgl);
  if (!sdkPromise) sdkPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://mapgl.2gis.com/api/js/v1';
    const timeout = setTimeout(reject, 8500);
    script.onload = () => {
      clearTimeout(timeout);
      if (window.mapgl?.Map) resolve(window.mapgl);
      else reject();
    };
    script.onerror = () => { clearTimeout(timeout); reject(); };
    document.head.append(script);
  });
  return sdkPromise;
}

export class CityMap {
  host = Object.assign(document.createElement('div'), { className: 'live-map' });
  markers = [];
  status = 'waiting';
  previewZoom = 1;
  markerKey = '';

  connect({ key, city, lang, places, results }) {
    const slot = document.querySelector('[data-map-slot]');
    if (!slot) {
      this.map?.destroy();
      this.map = null;
      this.markerKey = '';
      this.markers = [];
      this.status = this.status === 'failed' ? 'failed' : 'waiting';
      this.slot = null;
      return;
    }
    this.slot = slot;
    this.params = { city, lang, places, results };
    slot.append(this.host);
    if (this.map) {
      this.update();
      return;
    }
    if (this.status === 'failed') return this.feedback();
    if (!key) return this.feedback();
    if (this.status === 'loading') return;
    this.status = 'loading';
    const request = this.request = {};
    sdk().then(sdk => {
      if (this.request !== request || !this.slot?.isConnected) return;
      this.sdk = sdk;
      const map = new sdk.Map(this.host, {
        center: cities[this.params.city], zoom: 13, key, lang: this.params.lang,
        zoomControl: false, disableZoomOnScroll: true, defaultBackgroundColor: '#e9efe9'
      });
      this.map = map;
      const timeout = setTimeout(() => {
        if (this.map === map && this.status !== 'ready') this.fail();
      }, 8500);
      map.once('idle', () => {
        clearTimeout(timeout);
        if (this.map !== map) return;
        this.status = 'ready';
        this.update();
      });
      map.once('styleloaderror', () => {
        clearTimeout(timeout);
        if (this.map === map) this.fail();
      });
      map.on('click', event => {
        const id = String(event.targetData?.id ?? event.target?.id ?? '').split('_')[0];
        if (/^\d{4,22}$/.test(id)) location.hash = placeLink(id);
      });
      this.update();
    }).catch(() => {
      if (this.request === request && this.slot?.isConnected) this.fail();
    });
  }

  fail() {
    this.map?.destroy();
    this.map = null;
    this.status = 'failed';
    this.feedback();
  }

  update() {
    const { city, lang, places, results } = this.params;
    if (this.city !== city) {
      this.map.setCenter(cities[city]);
      this.map.setZoom(13);
      this.city = city;
    }
    if (this.lang !== lang) {
      this.map.setLanguage(lang);
      this.lang = lang;
    }
    const markerKey = city + lang + results + places.map(place => place.id).join(',');
    if (this.markerKey !== markerKey) {
      this.markers.forEach(marker => marker.destroy());
      const markers = places.filter(place => place.center);
      this.markers = markers.map(place => {
        const link = document.createElement('a');
        link.className = 'live-marker ' + place.color;
        link.href = placeLink(place.id);
        link.setAttribute('aria-label', local(lang, place.title));
        link.title = local(lang, place.title);
        link.innerHTML = icon(place.icon, 17);
        link.addEventListener('click', event => event.stopPropagation());
        return new this.sdk.HtmlMarker(this.map, { coordinates: place.center, html: link, anchor: [17, 22] });
      });
      if (results && markers.length) {
        this.map.setCenter(markers[0].center);
        this.map.setZoom(15);
      } else if (!results && this.markerKey) {
        this.map.setCenter(cities[city]);
        this.map.setZoom(13);
      }
      this.markerKey = markerKey;
    }
    this.feedback();
  }

  feedback() {
    const ready = this.status === 'ready';
    this.slot?.closest('[data-map-stage]')?.classList.toggle('live', ready);
    this.slot?.querySelector('.live-map')?.toggleAttribute('inert', !ready);
    const schematic = document.querySelector('.schematic-map');
    schematic?.style.setProperty('--map-scale', this.previewZoom);
    const message = document.querySelector('.map-status');
    if (!message) return;
    message.hidden = this.status !== 'failed';
    message.textContent = message.hidden ? '' : t(this.params.lang, 'mapUnavailable');
  }

  control(action) {
    if (this.map && this.status === 'ready') {
      if (action === 'recenter') {
        this.map.setCenter(cities[this.params.city]);
        this.map.setZoom(13);
      } else {
        this.map.setZoom(Math.max(4, Math.min(20, this.map.getZoom() + (action === 'zoom-in' ? 1 : -1))));
      }
    } else {
      this.previewZoom = action === 'recenter' ? 1 : Math.max(1, Math.min(1.6, this.previewZoom + (action === 'zoom-in' ? .2 : -.2)));
      this.feedback();
    }
  }
}
