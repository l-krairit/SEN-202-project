import { Component, signal } from '@angular/core';
import { Router, ActivatedRoute } from '@angular/router';
import { QRCodeComponent } from 'angularx-qrcode';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-qr-page',
  standalone: true,
  imports: [CommonModule, QRCodeComponent],
  templateUrl: './qr-page.component.html',
  styleUrls: ['./qr-page.component.css']
})
export class QrPageComponent {
  url = signal('https://example.com'); // default fallback
  fromId: number | null = null;
  page = signal<number>(1);         

  constructor(private router: Router, private route: ActivatedRoute) {
    this.route.queryParamMap.subscribe(params => {
      const link = params.get('link');
      const fromId = params.get('fromId');
      const pageParam = params.get('page');

      if (link) this.url.set(link);
      this.fromId = fromId ? +fromId : null;

      const p = pageParam ? +pageParam : 1;
      this.page.set(Number.isFinite(p) && p > 0 ? p : 1); 
    });
  }

  navigateToInfo() {
    const page = this.page();
    if (this.fromId !== null) {
      this.router.navigate(['/info', this.fromId], { queryParams: { page } });
    } else {
      this.router.navigate(['/directory'], { queryParams: { page } });
    }
  }
}
