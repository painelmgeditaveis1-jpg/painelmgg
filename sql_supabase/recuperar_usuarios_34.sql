-- Recuperação dos 34 usuários e saldos no novo Supabase
-- Execute APÓS rodar o 00_EXECUTAR_TUDO_COMPLETO.sql (ou se a tabela public.usuarios já existir)

INSERT INTO public.usuarios (
    id, nome, email, senha, phone, saldo, role, status,
    plano, plano_status, plano_desconto, plano_comissao, plano_validade, plano_ativado_em,
    register_ip, last_ip, last_seen, created_at
) VALUES
(1, 'Administrador MG', 'MG', 'Comida12.@', '(21) 99882-1029', 153535.00, 'admin', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, NULL, NULL, '2026-12-10 17:18:30.609+00', '2026-11-17 13:29:19.867885+00'),
(4, 'Pablo Ariel', 'pabloarielrodrigues06@gmail.com', '12471247Pb.', '51981068710', 0.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, '2804:54d0:bb20:e320:3c94:f60c:ed83:c4de', '2a09:bac3:cee:1c8c::2d8:47', '2026-12-09 02:53:54.698957+00', '2026-11-19 20:42:20.612177+00'),
(44, 'Juan brito', '11vitorgomes@gmail.com', 'abrel001', '63992455167', 29685.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, '2804:2664:41da:9400:c8a3:459b:5770:b2d3', '170.246.99.220', '2026-12-10 15:18:03.916+00', '2026-11-27 20:22:56.050977+00'),
(45, 'ADM BR7', 'br7', 'gustavobr7171', '(71) 99148-9040', 49860.00, 'admin', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, NULL, NULL, '2026-12-10 19:04:55.806+00', '2026-11-28 03:54:11.121955+00'),
(46, 'Negrini', 'bravosantoszxt@gmail.com', 'BpFYpdY4', '21 99934-4851', 4700.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, '45.180.87.173', '45.180.87.173', '2026-12-10 16:48:25.774+00', '2026-11-28 13:28:57.632225+00'),
(47, 'Kayky Ribeiro', 'ribeirozxs21@gmail.com', 'kbr220113', '62996044235', 0.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, '177.223.35.204', '177.223.35.204', '2026-12-09 02:53:54.698957+00', '2026-11-28 14:31:47.884102+00'),
(48, 'Dá Gueixa', 'paulinhobrasil78@gmail.com', 'Silva2020!', '21971940732', 15.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, '2804:7a2c:c118:800:31ad:16e9:9dd6:fd64', '2804:7a2c:c118:800:9b3c:2e06:10c:ac54', '2026-12-10 15:49:19.929+00', '2026-11-28 15:44:43.949824+00'),
(49, 'Arthur', 'machadoarthur684@gmail.com', '2azinnrlk', '21969036151', 85.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, '2804:2780:104:5300:b5de:f9ae:df0e:fb93', '45.229.217.115', '2026-12-09 21:42:13.373+00', '2026-11-29 13:16:37.743827+00'),
(51, 'Joao guilherme', 'joaoguilherme246@gmail.com', 'jaodnrt157', '86 994912805', 0.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, '45.239.190.179', '187.68.178.205', '2026-12-09 02:53:54.698957+00', '2026-11-30 11:28:21.471234+00'),
(52, 'Ronald Menezes', 'ay996380067@gmail.com', '07972796521R', '27992794316', 0.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, NULL, NULL, '2026-12-09 02:53:54.698957+00', '2026-12-01 02:10:01.023669+00'),
(53, 'Caique Victor', 'rdzinn1988@gmail.com', 'Poli514.', '31972216836', 0.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, NULL, NULL, '2026-12-09 02:53:54.698957+00', '2026-12-01 09:51:51.479325+00'),
(54, 'Matheus despachante', 'dedei.dedei1007@gmail.com', 'dedei1007', '21966393804', 210.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, '2804:388:902a:1f26:0:64:5bf8:fa01', '189.94.66.66', '2026-12-09 02:53:54.698957+00', '2026-12-03 00:49:53.696134+00'),
(55, 'Iaaac', 'slaska785@gmail.com', 'Aquarer09', '13991624945', 230.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, NULL, '177.58.213.215', '2026-12-09 02:53:54.698957+00', '2026-12-03 01:37:11.212607+00'),
(56, 'Desmanche Dono', 'desmanchedono@gmail.com', 'santos222', '47992827627', 5000.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, '2804:30c:1c71:5c00:40d3:3c97:3a9:6de2', '2804:30c:1c71:5c00:40d3:3c97:3a9:6de2', '2026-12-09 02:53:54.698957+00', '2026-12-03 01:44:10.659078+00'),
(57, 'Andressa  Silva', 'letaetiochico@gmail.com', '@Andressa123', '11981275328', 0.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, '2804:1468:8808:cd00:9872:b4f8:b9e0:8e28', '2804:1468:8808:cd00:9872:b4f8:b9e0:8e28', '2026-12-09 02:53:54.698957+00', '2026-12-03 16:09:51.784664+00'),
(58, 'Carlos Roberto', 'brahim4owell@gmail.com', 'Gatinho201@', '74999070286', 0.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, NULL, NULL, '2026-12-09 02:53:54.698957+00', '2026-12-03 23:37:44.147356+00'),
(59, 'Kaliana Iara vasconcelos', 'kalianasantana8@gmail.com', 'Issa0407@', '71999610229', 0.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, '2804:d47:5b27:0:ac94:df6c:b620:e4b7', '2804:d47:5b27:0:ac94:df6c:b620:e4b7', '2026-12-09 02:53:54.698957+00', '2026-12-04 02:31:59.361274+00'),
(60, 'Matheus Gustavo', 'torres.matheus180@gmail.com', '1122334455Am', '3599092784', 0.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, '2804:760:5d09:7a38:950c:d7cb:7a61:bb77', '2804:760:5d09:7a38:950c:d7cb:7a61:bb77', '2026-12-09 02:53:54.698957+00', '2026-12-04 22:27:22.283942+00'),
(61, 'Matheus Gustavo', 'torres.matheus180x@gmail.com', '1122334455Axm', '3599092784', 0.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, '2804:760:5d09:7a38:950c:d7cb:7a61:bb77', '2804:760:5d09:7a38:950c:d7cb:7a61:bb77', '2026-12-09 02:53:54.698957+00', '2026-12-04 22:46:45.482565+00'),
(62, 'Meirijane Souza', 'kelvesssouza2009@gmail.com', '16182429Ks', '71991305846', 0.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, '2804:49ec:a111:4e00:b87c:1001:df94:e18c', '2804:49ec:a111:4e00:b87c:1001:df94:e18c', '2026-12-09 08:20:23.698+00', '2026-12-06 15:13:25.455349+00'),
(63, 'Douglas Batista', 'doug98083365@gmail.com', '@Doug9808', '34997294993', 0.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, '131.221.50.197', '131.221.51.33', '2026-12-08 22:24:46.473+00', '2026-12-06 19:00:49.107563+00'),
(64, 'Thiago Alves da Silva Pereira', 'thiago999140@gmail.com', '@thiago123', '11963040847', 0.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, '2804:389:201a:1db:0:73:d03:ff01', '2804:389:201a:1db:0:73:d03:ff01', '2026-12-06 21:41:17.527+00', '2026-12-06 20:44:01.814615+00'),
(65, 'Professor', 'caiuadantas@hotmail.com', 'professor123', '71999034721', 0.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, '177.200.126.238', '177.200.126.127', '2026-12-10 19:04:52.176+00', '2026-12-07 02:18:34.453662+00'),
(66, 'Gtv7', 'gustavo71533@gmail.com', 'Guevini002@', '11992735585', 100.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, '201.42.36.146', '201.42.36.146', '2026-12-07 22:33:48.607+00', '2026-12-07 02:38:38.388416+00'),
(67, 'vitor kantor de amorim', 'heydiamanteneows@gmail.com', '211105#Vi', '11940124979', 100.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, NULL, NULL, '2026-12-08 02:16:33.726+00', '2026-12-07 02:50:23.992569+00'),
(68, 'MAMBANEGRA', 'mambanegralamambanegra@gmail.com', 'Geoo@204545', '85996097570', 0.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, '191.54.165.164', '191.54.165.164', '2026-12-07 19:46:50.806+00', '2026-12-07 17:26:45.304356+00'),
(69, 'Hazard Ltda', '12jhonatan101011@gmail.com', 'HAZARDLTDA2010', '87981711441', 0.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, NULL, NULL, '2026-12-09 05:03:18.802+00', '2026-12-08 15:49:05.151651+00'),
(71, 'breno damasceno', 'kathiaabrell@gmail.com', '1223144', '71982648800', 0.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, NULL, NULL, '2026-12-09 01:01:50.731+00', '2026-12-08 22:25:58.735431+00'),
(72, 'Júlio Cesar', 'adnasterr1@gmail.com', 'Dadinho1', '33997218554', 0.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, '2804:5c:676a:c100:b664:c358:5cd9:ef32', '2804:5c:676a:c100:b664:c358:5cd9:ef32', '2026-12-09 03:54:39.947+00', '2026-12-08 22:54:05.165965+00'),
(73, 'Bagunçeiro Do 7', 'bagunceirodo@gmail.com', '200825', '11926075305', 0.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, '187.84.117.125', '187.90.206.108', '2026-12-10 14:39:59.429+00', '2026-12-09 03:23:48.160646+00'),
(74, 'gustavo souza de lima', 'gldluxo@gmail.com', 'Gordinho#12', '11915487587', 0.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, '2804:14c:d08a:810a:d144:7639:9469:9d56', '2804:14c:d08a:810a:d144:7639:9469:9d56', '2026-12-09 15:22:52.215+00', '2026-12-09 03:49:54.748996+00'),
(76, 'Gold', 'goldtraplm01@gmail.com', 'goldtrap', '34984108137', 0.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, '2804:18:48a3:1a6d:18ef:ca44:cc8a:5852', '179.84.146.185', '2026-12-10 12:35:44.99+00', '2026-12-10 11:47:32.597467+00'),
(77, 'Bruxo Soluções Inteligente', '83luizoliveira@gmail.com', 'la230899', '83986130501', 100.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, NULL, NULL, '2026-12-10 16:21:21.144+00', '2026-12-10 16:03:52.194508+00'),
(78, 'Dgdo71', 'simondouglas972@gmail.com', '22052010Dg', '71984431936', 0.00, 'client', 'approved', 'Nenhum', 'inativo', 0, 0, 'Vitalício', NULL, '2804:7e58:8780:48:50d9:54c2:25a1:be0a', '2804:7e58:8780:48:50d9:54c2:25a1:be0a', '2026-12-10 16:50:21.455+00', '2026-12-10 16:31:40.146289+00')
ON CONFLICT (id) DO UPDATE SET
    nome = EXCLUDED.nome,
    email = EXCLUDED.email,
    senha = EXCLUDED.senha,
    phone = EXCLUDED.phone,
    saldo = EXCLUDED.saldo,
    role = EXCLUDED.role,
    status = EXCLUDED.status,
    plano = EXCLUDED.plano,
    plano_status = EXCLUDED.plano_status,
    plano_desconto = EXCLUDED.plano_desconto,
    plano_comissao = EXCLUDED.plano_comissao,
    plano_validade = EXCLUDED.plano_validade,
    plano_ativado_em = EXCLUDED.plano_ativado_em,
    register_ip = EXCLUDED.register_ip,
    last_ip = EXCLUDED.last_ip,
    last_seen = EXCLUDED.last_seen,
    created_at = EXCLUDED.created_at;

-- Atualiza sequência de IDs para próximos cadastros (79+)
SELECT setval(pg_get_serial_sequence('public.usuarios', 'id'), COALESCE(MAX(id), 1)) FROM public.usuarios;

-- Conferência
SELECT count(*) AS total_usuarios, sum(saldo) AS soma_saldos FROM public.usuarios;
