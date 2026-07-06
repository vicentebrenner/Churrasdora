using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Churrasdora.Business.Enums;
using Churrasdora.Business.Models;
using Churrasdora.Interfaces;
using Churrasdora.Interfaces.Repositorio;

namespace Churrasdora.Business.Services
{
    public class CalculadoraService : ICalculadoraService
    {
        // Constantes para fatores de consumo por pessoa (em kg)
        private const double ConsumoHomem = 0.5;
        private const double ConsumoIdoso = 0.4;
        private const double ConsumoMulher = 0.3;
        private const double ConsumoCrianca = 0.2;
        private const double ConsumoPetiscoPorPessoa = 0.15;
        private const double ProporcaoFrangoSuino = 0.2;
        private const double RedutorPetisco = 0.9;
        private const double FatorCarvaoGrande = 1.2;
        private const double PesoSacoCarvao = 5.0;
        private const double PrecoSacoCarvao = 25.0;
        private const double PrecoPadrao = 30.00;

        private readonly IPrecoProdutoRepository _precoProdutoRepository;

        /// <summary>
        /// Dicionário de fallback com preços médios por kg.
        /// Usado apenas quando a tabela PrecoProdutos estiver vazia
        /// (ex: primeira execução antes do scraper rodar).
        /// </summary>
        private static readonly Dictionary<string, double> PrecosMediosFallback = new Dictionary<string, double>
        {
            // Cortes Bovinos
            ["Picanha"]     = 85.00,
            ["Costela"]     = 35.00,
            ["Fraldinha"]   = 55.00,
            ["Alcatra"]     = 58.00,
            ["ContraFile"]  = 52.00,
            ["Maminha"]     = 48.00,
            ["Vazio"]       = 62.00,
            ["Entrecot"]    = 65.00,
            ["Chuleta"]     = 42.00,
            ["Cupim"]       = 40.00,
            ["FileMignon"]  = 95.00,
            ["Matambre"]    = 38.00,

            // Cortes Suínos
            ["Costelinha"]      = 32.00,
            ["Lombo"]           = 28.00,
            ["Pernil"]          = 22.00,
            ["Barriga"]         = 35.00,
            ["PicanhaSuina"]    = 38.00,
            ["CopaLombo"]       = 26.00,
            ["FileMignonSuino"] = 34.00,

            // Cortes de Frango
            ["Coxa"]        = 14.00,
            ["Sobrecoxa"]   = 16.00,
            ["Asa"]         = 18.00,
            ["Peito"]       = 22.00,
            ["Tulipa"]      = 24.00,
            ["CoxinhaDaAsa"] = 19.00,
            ["FileDePeito"] = 23.00,

            // Petiscos e Outros
            ["PaoDeAlho"]    = 15.00,
            ["Coracaozinho"] = 42.00,
            ["Salsichao"]    = 22.00,
            ["Linguica"]     = 25.00,
            ["Farofa"]       = 10.00,
            ["Pao"]          = 8.00,
            ["QueijoCoalho"] = 35.00,
            ["Maionese"]     = 15.00,
            ["Vinagrete"]    = 12.00,
            ["BatataAssada"] = 10.00,
            ["AbacaxiAssado"] = 10.00,
            ["SalGrosso"]    = 5.00,
        };

        // Cache em memória dos preços do banco para a requisição atual.
        // Carregado uma vez por instância (Scoped), evitando múltiplas queries ao banco.
        private Dictionary<string, double>? _precosCache;

        public CalculadoraService(IPrecoProdutoRepository precoProdutoRepository)
        {
            _precoProdutoRepository = precoProdutoRepository;
        }

        // Método principal do algoritmo: É aqui que todas as informações (Configurações e Convidados)
        // se juntam para calcular a quantidade e os itens necessários para o churrasco.
        public async Task<Resultado> Calcular(Configuracao config, Convidados convidados, string nomeEvento)
        {
            // Carrega os preços do banco de dados (ou fallback) uma única vez antes dos cálculos
            await CarregarPrecosAsync();

            // Cria um novo objeto que vai armazenar todo o resultado da conta (listas e valores).
            var resultado = new Resultado
            {
                NomeEvento = nomeEvento
            };

            // Regra de negócio (redutor de carne): 
            // Se houverem muitos tipos diferentes de petiscos selecionados (mais de 3), as pessoas tendem a comer menos carne.
            // Por isso, aplica-se um redutor de 10% (multiplica por 0.9) na quantidade total de carne calculada.
            double redutorPetisco = config.Petiscos.Count > 3 ? RedutorPetisco : 1.0;

            // 1. Calcula o peso base de carne necessário, considerando o perfil de cada convidado
            // 2. Multiplica pelo redutor (caso tenham muitos petiscos listados acima)
            double pesoTotalCarne = CalcularPesoTotal(convidados) * redutorPetisco;
            resultado.TotalCarneKg = pesoTotalCarne;

            // Processa as carnes bovinas (puxando da configuração recebida).
            // A carne bovina representa todo o montante de 'pesoTotalCarne' como base inicial de proporção.
            ProcessarCategoria(config.CortesBovinos, CategoriaItem.CarneBovina, pesoTotalCarne, config.CortesBovinos.Count, resultado);

            // Processa carnes de frango. Aqui assume-se que se a pessoa for ter frango no churrasco,
            // será na proporção de 20% adicionais (ou em cima do total) do peso calculado de carnes.
            ProcessarCategoria(config.CortesFrango, CategoriaItem.CarneFrango, pesoTotalCarne * ProporcaoFrangoSuino, config.CortesFrango.Count, resultado);

            // Processa carnes suínas, que, de forma parecida ao frango,
            // entram num cálculo proporcional de 20% em comparação ao total de carne principal.
            ProcessarCategoria(config.CortesSuinos, CategoriaItem.CarneSuina, pesoTotalCarne * ProporcaoFrangoSuino, config.CortesSuinos.Count, resultado);

            // Adiciona os petiscos (pão de alho, queijo coalho, coraçãozinho, etc.)
            int totalPessoas = convidados.CalcularTotalPessoas();
            foreach (var petisco in config.Petiscos)
            {
                string nome = petisco.ToString();
                double precoMedio = ObterPrecoMedio(nome);

                if (nome == "Pao")
                {
                    // Pão: 3 unidades por pessoa
                    double qtd = totalPessoas * 3;
                    double valor = qtd * 1.00; // Cada pão custa R$ 1,00
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "unidades", valor);
                }
                else if (nome == "AbacaxiAssado")
                {
                    // Abacaxi: 1 unidade serve 10 pessoas
                    double qtd = Math.Ceiling(totalPessoas / 10.0);
                    double valor = qtd * precoMedio; // R$ 10.00 por unidade
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "unidades", valor);
                }
                else if (nome == "PaoDeAlho")
                {
                    // Pão de alho: 1 pacote serve 4 pessoas
                    double qtd = Math.Ceiling(totalPessoas / 4.0);
                    double valor = qtd * precoMedio; // R$ 15.00 por pacote
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "pacotes", valor);
                }
                else if (nome == "QueijoCoalho")
                {
                    // Queijo Coalho: 1 pacote serve 4 pessoas
                    double qtd = Math.Ceiling(totalPessoas / 4.0);
                    double valor = qtd * precoMedio; // R$ 35.00 por pacote
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "pacotes", valor);
                }
                else if (nome == "Maionese")
                {
                    // Maionese: 1 pote (500g) serve 10 pessoas
                    double qtd = Math.Ceiling(totalPessoas / 10.0);
                    double valor = qtd * precoMedio; // R$ 15.00 por pote
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "potes", valor);
                }
                else if (nome == "Farofa")
                {
                    // Farofa: 1 pacote (500g) serve 15 pessoas
                    double qtd = Math.Ceiling(totalPessoas / 15.0);
                    double valor = qtd * precoMedio; // R$ 10.00 por pacote
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "pacotes", valor);
                }
                else if (nome == "SalGrosso")
                {
                    // Sal Grosso: 1kg serve 10 pessoas
                    double qtd = Math.Ceiling(totalPessoas / 10.0);
                    double valor = qtd * precoMedio; // R$ 5.00 por kg
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "kg", valor);
                }
                else
                {
                    // Outros petiscos por peso (Coraçãozinho, Salsichão, Linguiça, Vinagrete, Batata)
                    double qtd = totalPessoas * ConsumoPetiscoPorPessoa;
                    double valor = qtd * precoMedio;
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "kg", valor);
                }
            }

            // Se o usuário marcou na tela que quer calcular o Carvão...
            if (config.CalcularCarvao)
            {
                // Regra para o Carvão: 
                // Se vai ter mais de 10Kg de carne, é um churrasco possivelmente longo, vai queimar mais carvão. Fator ganha 20%.
                double fatorCarvao = pesoTotalCarne >= 10.0 ? FatorCarvaoGrande : 1.0;
                double totalCarvaoKg = pesoTotalCarne * fatorCarvao;

                // Cada saco de carvão tem em média 5kg. Então divide-se o peso total do carvão necessário por 5.
                // Math.Ceiling arredonda para cima, pois não se vende saco fragmentado no mercado (ex: precisa de 6kg = leva 2 sacos de 5kg).
                resultado.SacosCarvao = (int)Math.Ceiling(totalCarvaoKg / PesoSacoCarvao);

                // Adiciona o carvão na lista de itens que devem ser comprados.
                AdicionarItemCompra(resultado, "Carvão", CategoriaItem.Outros, resultado.SacosCarvao, "Saco 5kg", resultado.SacosCarvao * PrecoSacoCarvao);
            }

            // Depois de calcular todos os valores em R$ da lista de compras, 
            // chama um método do próprio 'Resultado' que pega o Custo Total aproximado e divide APENAS pelas pessoas que bebem/pagam.
            resultado.CalcularDivisaoPorPagante(convidados);

            // Retorna o resultado completo de volta pra quem chamou o Algoritmo (como um Controller).
            return resultado;
        }

        /// <summary>
        /// Carrega os preços do banco de dados para o cache em memória desta instância.
        /// Se o banco estiver vazio, usa o dicionário de fallback com preços hardcoded.
        /// </summary>
        private async Task CarregarPrecosAsync()
        {
            if (_precosCache != null) return; // Já carregado para esta requisição

            try
            {
                var precosNoBanco = (await _precoProdutoRepository.ObterTodos()).ToList();

                if (precosNoBanco.Count > 0)
                {
                    // Banco tem dados: usa preços reais do scraping
                    _precosCache = precosNoBanco.ToDictionary(
                        p => p.NomeProduto,
                        p => (double)p.ValorPorKg);
                }
                else
                {
                    // Banco vazio (primeira execução ou scraper ainda não rodou): usa fallback
                    _precosCache = new Dictionary<string, double>(PrecosMediosFallback);
                }
            }
            catch
            {
                // Em caso de falha na consulta ao banco, usa fallback para não quebrar a calculadora
                _precosCache = new Dictionary<string, double>(PrecosMediosFallback);
            }
        }

        // Método auxiliar para calcular quantos Quilos de carne a festa inteira irá consumir.
        // Ele multiplica a quantidade de cada tipo de pessoa por um fator de consumo diferente.
        private double CalcularPesoTotal(Convidados c)
        {
            return ((c.Homens * ConsumoHomem) +    // Homem come em média 500g (0.5kg)
                    (c.Idosos * ConsumoIdoso) +    // Idoso come em média 400g (0.4kg)
                    (c.Mulheres * ConsumoMulher) + // Mulher come em média 300g (0.3kg)
                    (c.Criancas * ConsumoCrianca)); // Criança come em média 200g (0.2kg)
        }

        // Método auxiliar para adicionar itens à lista de compras
        private void AdicionarItemCompra(Resultado resultado, string nome, CategoriaItem categoria, double quantidade, string unidade, double valorAproximado)
        {
            resultado.ListaDeCompras.Add(new ItemCompra
            {
                NomeEvento = resultado.NomeEvento,
                Nome = ObterNomeExibicao(nome),
                Categoria = categoria,
                Quantidade = quantidade,
                UnidadeMedida = unidade,
                ValorAproximado = valorAproximado,
                Comprado = false
            });
        }

        // Traduz o nome do Enum para uma exibição amigável com espaços e acentuação
        private string ObterNomeExibicao(string nomeEnum)
        {
            return nomeEnum switch
            {
                "ContraFile"    => "Contra Filé",
                "FileMignon"    => "Filé Mignon",
                "PicanhaSuina"  => "Picanha Suína",
                "CopaLombo"     => "Copa Lombo",
                "FileMignonSuino" => "Filé Mignon Suíno",
                "Sobrecoxa"     => "Sobre Coxa",
                "CoxinhaDaAsa"  => "Coxinha da Asa",
                "FileDePeito"   => "Filé de Peito",
                "PaoDeAlho"     => "Pão de Alho",
                "Coracaozinho"  => "Coraçãozinho",
                "Salsichao"     => "Salsichão",
                "Linguica"      => "Linguiça",
                "Pao"           => "Pão",
                "QueijoCoalho"  => "Queijo Coalho",
                "BatataAssada"  => "Batata Assada",
                "AbacaxiAssado" => "Abacaxi Assado",
                "SalGrosso"     => "Sal Grosso",
                _               => nomeEnum
            };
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
                AdicionarItemCompra(res, nome, categoria, pesoPorItem, "kg", pesoPorItem * ObterPrecoMedio(nome));
            }
        }

        /// <summary>
        /// Retorna o preço por kg de um item.
        /// Prioridade: (1) Cache carregado do banco (preços do scraper) → (2) Fallback hardcoded.
        /// </summary>
        private double ObterPrecoMedio(string nomeItem)
        {
            // Tenta o cache (já carregado do banco ou fallback)
            if (_precosCache != null && _precosCache.TryGetValue(nomeItem, out double precoCache))
                return precoCache;

            // Última linha de defesa: fallback direto
            return PrecosMediosFallback.TryGetValue(nomeItem, out double precoFallback)
                ? precoFallback
                : PrecoPadrao;
        }
    }
}