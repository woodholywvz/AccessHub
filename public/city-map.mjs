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
  markerKey = '';

  connect(params) {
    const slot = document.querySelector('[data-map-slot]');
    if (!slot) {
      if (this.map) this.camera = { city: this.city, center: this.map.getCenter(), zoom: this.map.getZoom() };
      this.map?.destroy();
      this.map = null;
      this.markerKey = '';
      this.markers = [];
      this.status = this.status === 'failed' ? 'failed' : 'waiting';
      this.slot = null;
      return;
    }
    this.slot = slot;
    this.params = params;
    slot.append(this.host);
    if (!slot.getBoundingClientRect().width) return;
    if (this.map) {
      this.update();
      return;
    }
    if (this.status === 'failed') return this.feedback();
    if (!params.key) return this.feedback();
    if (this.status === 'loading') return;
    this.status = 'loading';
    const request = this.request = {};
    sdk().then(sdk => {
      if (this.request !== request || !this.slot?.isConnected) return;
      if (!this.slot.getBoundingClientRect().width) { this.status = 'waiting'; return; }
      this.sdk = sdk;
      const remembered = this.camera?.city === this.params.city ? this.camera : null;
      const map = new sdk.Map(this.host, {
        center: remembered?.center || cities[this.params.city], zoom: remembered?.zoom || 14, key: this.params.key, lang: this.params.lang,
        zoomControl: false, disableZoomOnScroll: true, defaultBackgroundColor: '#e9efe9'
      });
      this.map = map;
      this.city = this.params.city;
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
        if (/^\d{4,22}$/.test(id)) this.params.onSelection(id);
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
    const { city, lang, places, query, area, selection } = this.params;
    if (this.city !== city) {
      this.map.setCenter(cities[city]);
      this.map.setZoom(14);
      this.city = city;
    }
    if (this.lang !== lang) {
      this.map.setLanguage(lang);
      this.lang = lang;
    }
    const markerKey = city + lang + selection + places.map(place => place.id).join(',');
    if (this.markerKey !== markerKey) {
      this.markers.forEach(marker => marker.destroy());
      const markers = places.filter(place => place.center);
      this.markers = markers.map(place => {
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
        return new this.sdk.HtmlMarker(this.map, { coordinates: place.center, html: link, anchor: [17, 22] });
      });
      const resultKey = city + '|' + query;
      if (!area && markers.length && this.resultKey !== resultKey) {
        this.resultKey = resultKey;
        if (markers.length === 1) {
          this.map.setCenter(markers[0].center);
          this.map.setZoom(15);
        } else {
          const lons = markers.map(place => place.center[0]);
          const lats = markers.map(place => place.center[1]);
          const west = Math.min(...lons), east = Math.max(...lons), south = Math.min(...lats), north = Math.max(...lats);
          if (east - west >= .003 || north - south >= .003) {
            this.map.fitBounds({ southWest: [west, south], northEast: [east, north] }, { padding: { top: 76, right: 60, bottom: 70, left: 60 } });
          } else {
            this.map.setCenter([(west + east) / 2, (south + north) / 2]);
            this.map.setZoom(16);
          }
        }
      }
      this.markerKey = markerKey;
    }
    this.feedback();
  }

  feedback() {
    const ready = this.status === 'ready';
    this.slot?.closest('[data-map-stage]')?.classList.toggle('live', ready);
    this.slot?.querySelector('.live-map')?.toggleAttribute('inert', !ready);
    const message = this.slot?.parentElement?.querySelector('.map-status');
    if (!message) return;
    message.textContent = t(this.params.lang, this.status === 'failed' || !this.params.key && this.params.checked ? 'mapUnavailable' : 'mapLoading');
  }

  center() {
    return this.status === 'ready' ? this.map.getCenter() : null;
  }

  control(action) {
    if (this.map && this.status === 'ready') {
      if (action === 'recenter') {
        this.map.setCenter(cities[this.params.city]);
        this.map.setZoom(14);
      } else {
        this.map.setZoom(Math.max(4, Math.min(20, this.map.getZoom() + (action === 'zoom-in' ? 1 : -1))));
      }
    }
  }
}
