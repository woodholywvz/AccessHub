import { cities } from './discover.mjs';
import { t, local } from './i18n.mjs';
import { icon, placeLink } from './ui.mjs';

const leaflet = 'https://unpkg.com/leaflet@1.9.4/dist/';
const tiles = 'https://tile0.maps.2gis.com/v2/tiles/online_sd/{z}/{x}/{y}.png?key=';
const coordinates = ([lon, lat]) => [lat, lon];
let sdkPromise;

function loadAsset(element) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(failed, 8000);
    function failed() {
      clearTimeout(timeout);
      element.remove();
      reject(new Error('Could not load the map library'));
    }
    element.onload = () => { clearTimeout(timeout); resolve(); };
    element.onerror = failed;
    document.head.append(element);
  });
}

function sdk() {
  if (!sdkPromise) {
    const stylesheet = Object.assign(document.createElement('link'), {
      rel: 'stylesheet', href: leaflet + 'leaflet.css', crossOrigin: 'anonymous',
      integrity: 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY='
    });
    const script = Object.assign(document.createElement('script'), {
      src: leaflet + 'leaflet.js', crossOrigin: 'anonymous',
      integrity: 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo='
    });
    sdkPromise = Promise.all([loadAsset(stylesheet), loadAsset(script)]).then(() => window.L).catch(error => {
      stylesheet.remove();
      script.remove();
      sdkPromise = null;
      throw error;
    });
  }
  return sdkPromise;
}

export class CityMap {
  host = Object.assign(document.createElement('div'), { className: 'live-map' });
  observer = new ResizeObserver(() => this.show());
  status = 'waiting';
  markerKey = '';

  connect(params) {
    this.observer.disconnect();
    this.params = params;
    this.slot = document.querySelector('[data-map-slot]');
    if (!this.slot) {
      if (this.map) this.camera = { city: this.city, center: this.map.getCenter(), zoom: this.map.getZoom(), resultKey: this.resultKey };
      this.reset();
      return;
    }
    this.slot.append(this.host);
    this.observer.observe(this.slot);
    this.show();
  }

  show() {
    if (!this.slot?.getBoundingClientRect().width) return;
    this.feedback();
    if (this.map) {
      this.map.invalidateSize({ pan: false });
      this.update();
      return;
    }
    if (!this.params.key || this.status !== 'waiting') return;
    this.status = 'loading';
    const request = this.request = {};
    sdk().then(leaflet => {
      if (this.request !== request) return;
      if (!this.slot?.getBoundingClientRect().width) { this.status = 'waiting'; return; }
      this.leaflet = leaflet;
      this.city = this.params.city;
      const camera = this.camera?.city === this.city ? this.camera : null;
      const map = this.map = leaflet.map(this.host, {
        center: camera?.center || coordinates(cities[this.city]), zoom: camera?.zoom || 14,
        minZoom: 4, maxZoom: 19, zoomControl: false, scrollWheelZoom: false
      });
      this.resultKey = camera?.resultKey || '';
      map.attributionControl.setPrefix(false);
      this.markers = leaflet.layerGroup().addTo(map);
      this.update();
      const layer = leaflet.tileLayer(tiles + encodeURIComponent(this.params.key), {
        maxZoom: 19, attribution: '<a href="https://2gis.kz/">© 2ГИС</a>'
      });
      this.loadTimeout = setTimeout(() => this.fail(), 10000);
      layer.once('tileload', () => {
        clearTimeout(this.loadTimeout);
        this.status = 'ready';
        this.feedback();
      });
      layer.on('load', () => { if (this.status === 'loading') this.fail(); });
      layer.addTo(map);
    }).catch(() => {
      if (this.request === request) this.fail();
    });
  }

  reset() {
    clearTimeout(this.loadTimeout);
    this.request = null;
    this.map?.remove();
    this.map = null;
    this.markerKey = '';
    this.resultKey = '';
    this.status = 'waiting';
  }

  fail() {
    this.reset();
    this.status = 'failed';
    this.feedback();
  }

  update() {
    const { city, lang, places, query, area, selection, filter } = this.params;
    this.host.setAttribute('aria-label', t(lang, 'mapTitle'));
    if (this.city !== city) {
      this.map.setView(coordinates(cities[city]), 14, { animate: false });
      this.city = city;
    }
    const markerKey = [city, lang, selection, ...places.map(place => place.id)].join('|');
    if (this.markerKey === markerKey) return;
    this.markerKey = markerKey;
    this.markers.clearLayers();
    const located = places.filter(place => place.center);
    for (const place of located) {
      const link = document.createElement('a');
      link.className = 'live-marker' + (place.id === selection ? ' is-selected' : '') + (place.hasPlan ? ' has-plan' : '');
      link.href = placeLink(place.id);
      link.setAttribute('aria-label', local(lang, place.title));
      link.title = local(lang, place.title);
      link.innerHTML = icon(place.hasPlan ? 'layers' : 'pin', 16);
      link.addEventListener('click', event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        event.stopPropagation();
        this.params.onSelection(place.id);
      });
      const marker = this.leaflet.divIcon({ html: link, className: 'live-marker-wrap', iconSize: [31, 31], iconAnchor: [15, 15] });
      this.leaflet.marker(coordinates(place.center), { icon: marker, keyboard: false, interactive: false }).addTo(this.markers);
    }
    const resultKey = [city, query, filter].join('|');
    if (!area && located.length && this.resultKey !== resultKey) {
      this.resultKey = resultKey;
      this.map.fitBounds(located.map(place => coordinates(place.center)), {
        animate: false, maxZoom: located.length === 1 ? 15 : 16, padding: [58, 64]
      });
    }
  }

  feedback() {
    const ready = this.status === 'ready';
    this.host.toggleAttribute('inert', !ready);
    this.slot?.closest('[data-map-stage]')?.classList.toggle('live', ready);
    const message = this.slot?.parentElement?.querySelector('.map-status');
    if (!message) return;
    const unavailable = this.status === 'failed' || (!this.params.key && this.params.checked);
    message.textContent = t(this.params.lang, unavailable ? 'mapUnavailable' : 'mapLoading');
    const external = message.parentElement.querySelector('.map-external');
    external.hidden = !unavailable;
  }

  center() {
    if (this.status !== 'ready') return null;
    const { lng, lat } = this.map.getCenter().wrap();
    return [lng, lat];
  }

  control(action) {
    if (this.status !== 'ready') return;
    if (action === 'recenter') this.map.setView(coordinates(cities[this.params.city]), 14);
    else if (action === 'zoom-in') this.map.zoomIn();
    else this.map.zoomOut();
  }
}
