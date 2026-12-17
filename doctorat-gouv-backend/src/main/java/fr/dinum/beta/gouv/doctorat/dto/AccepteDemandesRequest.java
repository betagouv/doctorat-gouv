package fr.dinum.beta.gouv.doctorat.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import jakarta.validation.constraints.NotNull;

/**
 * DTO de requête pour fermer/rouvrir les demandes de mise en relation sur un
 * sujet ou une offre (ticket 235). Seul ce champ est modifiable : toute autre
 * propriété envoyée par le client est rejetée (400).
 */
@JsonIgnoreProperties(ignoreUnknown = false)
public class AccepteDemandesRequest {

    @NotNull(message = "Le champ accepteDemandes est obligatoire")
    private Boolean accepteDemandes;

    public Boolean getAccepteDemandes() { return accepteDemandes; }
    public void setAccepteDemandes(Boolean accepteDemandes) { this.accepteDemandes = accepteDemandes; }
}
