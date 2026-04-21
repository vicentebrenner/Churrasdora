using System;
using System.Collections.Generic;
using System.Linq;
using Churrasdora.Business.Enums;
using Churrasdora.Business.Models;
using Churrasdora.Interfaces;

namespace Churrasdora.Business.Services
{
    public class CalculadoraService : ICalculadoraService
    {
        // Método principal do algoritmo: É aqui que todas as informações (Configurações e Convidados)
        // se juntam para calcular a quantidade e os itens necessários para o churrasco.
        public Resultado Calcular(Configuracao config, Convidados convidados, string nomeEvento)
        {
            // Cria um novo objeto que vai armazenar todo o resultado da conta (listas e valores).
            var resultado = new Resultado
            {
                NomeEvento = nomeEvento
            };

            // Regra de negócio (redutor de carne): 
            // Se houverem muitos tipos diferentes de petiscos selecionados (mais de 3), as pessoas tendem a comer menos carne.
            // Por isso, aplica-se um redutor de 10% (multiplica por 0.9) na quantidade total de carne calculada.
            double redutorPetisco = config.Petiscos.Count > 3 ? 0.9 : 1.0;

            // 1. Calcula o peso base de carne necessário, considerando o perfil de cada convidado
            // 2. Multiplica pelo redutor (caso tenham muitos petiscos listados acima)
            double pesoTotalCarne = CalcularPesoTotal(convidados) * redutorPetisco;
            resultado.TotalCarneKg = pesoTotalCarne;

            // Processa as carnes bovinas (puxando da configuração recebida).
            // A carne bovina representa todo o montante de 'pesoTotalCarne' como base inicial de proporção.
            ProcessarCategoria(config.CortesBovinos, CategoriaItem.CarneBovina, pesoTotalCarne, config.CortesBovinos.Count, resultado);

            // Processa carnes de frango. Aqui assume-se que se a pessoa for ter frango no churrasco,
            // será na proporção de 20% adicionais (ou em cima do total) do peso calculado de carnes.
            ProcessarCategoria(config.CortesFrango, CategoriaItem.CarneFrango, pesoTotalCarne * 0.2, config.CortesFrango.Count, resultado);

            // Processa carnes suínas, que, de forma parecida ao frango,
            // entram num cálculo proporcional de 20% em comparação ao total de carne principal.
            ProcessarCategoria(config.CortesSuinos, CategoriaItem.CarneSuina, pesoTotalCarne * 0.2, config.CortesSuinos.Count, resultado);

            // Adiciona os petiscos (pão de alho, queijo coalho, coraçãozinho, etc.)
            foreach (var petisco in config.Petiscos)
            {
                string nome = petisco.ToString();
                
                // Regra para petiscos: Cada pessoa vai comer, em média, 150 gramas (0.15 Kg) de petiscos.
                // O método 'CalcularTotalPessoas()' soma homens, mulheres, idosos e crianças.
                double qtdPetisco = convidados.CalcularTotalPessoas() * 0.15;

                // Salva esse petisco na lista final de compras (carrinho) do Churrasco
                resultado.ListaDeCompras.Add(new ItemCompra
                {
                    NomeEvento = nomeEvento,
                    Nome = nome,
                    Categoria = CategoriaItem.Petisco, // Define internamente que a categoria é Petisco
                    Quantidade = qtdPetisco,
                    UnidadeMedida = "kg",
                    ValorAproximado = qtdPetisco * ObterPrecoMedio(nome), // Exemplo: 0.15 * R$15.00
                    Comprado = false // Controle para a tela de compras (se o usuário já marcou com 'check' ou não)
                });
            }

            // Se o usuário marcou na tela que quer calcular o Carvão...
            if (config.CalcularCarvao)
            {
                // Regra para o Carvão: 
                // Se vai ter mais de 10Kg de carne, é um churrasco possivelmente longo, vai queimar mais carvão. Fator ganha 20%.
                double fatorCarvao = pesoTotalCarne >= 10.0 ? 1.2 : 1.0;
                double totalCarvaoKg = pesoTotalCarne * fatorCarvao;

                // Cada saco de carvão tem em média 5kg. Então divide-se o peso total do carvão necessário por 5.
                // Math.Ceiling arredonda para cima, pois não se vende saco fragmentado no mercado (ex: precisa de 6kg = leva 2 sacos de 5kg).
                resultado.SacosCarvao = (int)Math.Ceiling(totalCarvaoKg / 5.0);

                // Adiciona o carvão na lista de itens que devem ser comprados.
                resultado.ListaDeCompras.Add(new ItemCompra
                {
                    NomeEvento = nomeEvento,
                    Nome = "Carvão",
                    Categoria = CategoriaItem.Outros,
                    Quantidade = resultado.SacosCarvao,
                    UnidadeMedida = "Saco 5kg", // Unidade é saco em vez de quilos
                    ValorAproximado = resultado.SacosCarvao * 25.0, // Preço fixo assumido de R$ 25 por saco
                    Comprado = false
                });
            }

            // Depois de calcular todos os valores em R$ da lista de compras, 
            // chama um método do próprio 'Resultado' que pega o Custo Total aproximado e divide APENAS pelas pessoas que bebem/pagam.
            resultado.CalcularDivisaoPorPagante(convidados);
            
            // Retorna o resultado completo de volta pra quem chamou o Algoritmo (como um Controller).
            return resultado;
        }

        // Método auxiliar para calcular quantos Quilos de carne a festa inteira irá consumir.
        // Ele multiplica a quantidade de cada tipo de pessoa por um fator de consumo diferente.
        private double CalcularPesoTotal(Convidados c)
        {
            return ((c.Homens * 0.5) +   // Homem come em média 500g (0.5kg)
                    (c.Idosos * 0.4) +   // Idoso come em média 400g (0.4kg)
                    (c.Mulheres * 0.3) + // Mulher come em média 300g (0.3kg)
                    (c.Criancas * 0.2)); // Criança come em média 200g (0.2kg)
        }

        // Método genérico que processa qualquer tipo de item (Bovino, Suíno, Frango) e joga na lista de compras.
        // Parâmetros:
        // - cortes: A lista do que foi escolhido na interface (Ex: Só picanha, ou picanha e maminha)
        // - categoria: Categoria do item (Enum) para organizar tudo corretamente
        // - pesoTotal: Quantidade total (em Kg) reservada para TODA essa categoria de carnes
        // - totalCortes: Quantos cortes diferentes o usuário escolheu (para dividir o peso)
        // - res: A classe Resultado que está sendo montada
        private void ProcessarCategoria<T>(List<T> cortes, CategoriaItem categoria, double pesoTotal, int totalCortes, Resultado res)
        {
            // Se o usuário não escolheu nenhuma carne para essa categoria específica, não faz nada (encerra).
            if (totalCortes == 0) return;

            // Divide a quantidade de carne equitativamente pela quantidade de cortes diferentes escolhidos.
            // Exemplo: 10Kg de carne entre Picanha e Maminha = 5Kg para cada tipo.
            double pesoPorItem = pesoTotal / totalCortes;

            // Loop para cadastrar cada corte de carne no "carrinho" (na lista)
            foreach (var corte in cortes)
            {
                // Pega o nome descritivo (ex: 'Picanha') do Enumerador
                string nome = corte?.ToString() ?? "Item";
                
                // Insere no carrinho de compras
                res.ListaDeCompras.Add(new ItemCompra
                {
                    NomeEvento = res.NomeEvento,
                    Nome = nome,
                    Categoria = categoria,
                    Quantidade = pesoPorItem,
                    UnidadeMedida = "kg",
                    ValorAproximado = pesoPorItem * ObterPrecoMedio(nome), // Busca o valor unitário na tabela de preços padrão
                    Comprado = false
                });
            }
        }

        // Método que funciona como um "banco de dados" fake/simples de preços do mercadinho.
        // Lê o nome da carne/item em string e retorna o preço por kg correspondente.
        private double ObterPrecoMedio(string nomeItem)
        {
            // O 'switch' é como vários "IFs" baseados numa string: "Se for Picanha retorna 85, etc"
            return nomeItem switch
            {
                // === CORTES BOVINOS ===
                "Picanha" => 85.00,
                "Costela" => 45.00,
                "Fraldinha" => 55.00,
                "Alcatra" => 58.00,
                "ContraFile" => 52.00,
                "Maminha" => 48.00,
                "Vazio" => 62.00,
                "Entrecot" => 65.00,
                "Chuleta" => 42.00,
                "Cupim" => 40.00,
                "FileMignon" => 95.00,
                "Matambre" => 38.00,

                // === CORTES SUÍNOS ===
                "Costelinha" => 32.00,
                "Lombo" => 28.00,
                "Pernil" => 22.00,
                "Barriga" => 35.00,
                "PicanhaSuina" => 38.00,
                "CopaLombo" => 26.00,
                "FileMignonSuino" => 34.00,

                // === CORTES DE FRANGO ===
                "Coxa" => 14.00,
                "Sobrecoxa" => 16.00,
                "Asa" => 18.00,
                "Peito" => 22.00,
                "Tulipa" => 24.00,
                "CoxinhaDaAsa" => 19.00,
                "FileDePeito" => 23.00,

                // === PETISCOS E OUTROS ===
                "PaoDeAlho" => 15.00,
                "Coracaozinho" => 42.00,
                "Salsichao" => 22.00,
                "Linguica" => 25.00,
                "Farofa" => 10.00,
                "Pao" => 8.00,
                "QueijoCoalho" => 35.00,
                "Maionese" => 15.00,
                "Vinagrete" => 12.00,
                "BatataAssada" => 10.00,
                "AbacaxiAssado" => 10.00,

                // Default: Caso tentem buscar um preço para algo que não está mapeado no código, assume-se R$ 30 o kg.
                _ => 30.00
            };
        }
    }
}