import { Component, AfterViewInit, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { I18nService } from '../services/i18n-service';
import { AuthService } from '../services/auth.service';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    RouterLinkActive,
	TranslateModule
  ],
  templateUrl: './header.html',
  styleUrl: './header.scss',
})
export class Header implements AfterViewInit {

  showBanner = true;
  currentLang: 'fr' | 'en' = (localStorage.getItem('lang') as 'fr' | 'en') || 'fr';
  langMenuOpen = false;
  langMenuOpenMobile = false;
  userMenuOpen = false;


  constructor(private i18n: I18nService, public authService: AuthService, private router: Router) { }

  ngAfterViewInit(): void {
    const burger = document.querySelector(".mobile-burger") as HTMLElement;
    const mobileMenu = document.querySelector(".mobile-menu") as HTMLElement;
    const closeBtn = document.querySelector(".mobile-menu-close") as HTMLElement;

    if (!burger || !mobileMenu) return;

    // Ouvrir le menu
    burger.addEventListener("click", () => {
      mobileMenu.classList.add("open");
    });

    // Fermer via bouton X
    if (closeBtn) {
      closeBtn.addEventListener("click", () => {
        mobileMenu.classList.remove("open");
      });
    }

    // Fermer en cliquant en dehors
    document.addEventListener("click", (e: Event) => {
      if (!mobileMenu.classList.contains("open")) return;

      const target = e.target as HTMLElement;
      const clickedInsideMenu = mobileMenu.contains(target);
      const clickedBurger = burger.contains(target);

      if (!clickedInsideMenu && !clickedBurger) {
        mobileMenu.classList.remove("open");
      }
    });
  }
  
  changeLang(lang: 'fr' | 'en') {
    this.currentLang = lang;
    this.i18n.useLang(lang);
  }

  @HostListener('document:keydown.escape')
  onEscapePress(): void {
    this.langMenuOpen = false;
    this.langMenuOpenMobile = false;
    this.closeMobileMenuAndReturnFocus();
  }

  toggleLangMenu(event: MouseEvent) {
    event.stopPropagation();
    this.langMenuOpen = !this.langMenuOpen;
  }

  toggleUserMenu(event: MouseEvent) {
    event.stopPropagation();
    this.userMenuOpen = !this.userMenuOpen;
  }

  get userFullName(): string {
    const u = this.authService.currentUser();
    return u ? `${u.prenom} ${u.nom}`.toUpperCase() : '';
  }

  @HostListener('document:click')
  closeMenu() {
    this.langMenuOpen = false;
    this.userMenuOpen = false;
  }


  onSearchForHeader(event: Event) {
    event.preventDefault();
  }

  closeBanner() {
    this.showBanner = false;
  }

  logout(): void {
    // NE PAS purger ici : le composant /logout lit prc_id_token et
    // prc_end_session_url AVANT de purger. Sinon le redirect PRC
    // ne se declenche jamais (valeurs deja supprimees).
    this.router.navigate(['/logout']);
  }

  /** Lien "Mon profil" selon le rôle (candidat vs directeur de thèse). */
  get espaceLink(): string {
    return this.authService.currentUser()?.role === 'DIRECTEUR_THESE'
      ? '/espace-directeur-these'
      : '/espace-demandeur';
  }

  /** Lien "Tableau de bord" selon le rôle. */
  get tableauLink(): string {
    return this.authService.currentUser()?.role === 'DIRECTEUR_THESE'
      ? '/tableau-de-bord-directeur-these'
      : '/tableau-de-bord-demandeur';
  }

  private closeMobileMenuAndReturnFocus(): void {
    const mobileMenu = document.querySelector('.mobile-menu') as HTMLElement;
    const burger = document.querySelector('.mobile-burger') as HTMLElement;
    if (mobileMenu && mobileMenu.classList.contains('open')) {
      mobileMenu.classList.remove('open');
      if (burger) burger.focus();
    }
  }
}
